"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getCurrentBrand } from "@/lib/brand";
import { runContentPipeline, type ContentPipelineInput } from "@/lib/pipelines/content-pipeline";
import { extractBrandPreference } from "@/lib/agents/preference-extractor";

export async function generatePost(input: ContentPipelineInput) {
  const brand = await getCurrentBrand();
  if (!brand) return { ok: false as const, error: "No se encontró una marca para este usuario" };

  const supabase = await createClient();
  const result = await runContentPipeline(supabase, brand, input);

  revalidatePath("/content");
  revalidatePath("/calendar");
  return result;
}

export async function listRecentContent() {
  const brand = await getCurrentBrand();
  if (!brand) return [];
  const supabase = await createClient();
  const { data } = await supabase
    .from("content_items")
    .select("id, kind, status, created_at, workflow_run_id, brand_items(title), content_versions(copy, version_number, content_assets(storage_key, kind))")
    .eq("brand_id", brand.id)
    .order("created_at", { ascending: false })
    .limit(10);
  if (!data) return [];

  // URLs firmadas se generan acá (no se guardan: el storage_key es lo
  // persistente, la firma expira) para poder mostrar el diseño/video en la lista.
  return Promise.all(
    data.map(async (item) => {
      const versions = item.content_versions as unknown as { content_assets?: { storage_key: string; kind: string }[] }[] | null;
      const asset = versions?.[0]?.content_assets?.[0];
      if (!asset) return { ...item, imageUrl: null as string | null, videoUrl: null as string | null };
      const { data: signed } = await supabase.storage.from("content-assets").createSignedUrl(asset.storage_key, 60 * 60);
      return {
        ...item,
        imageUrl: asset.kind === "image" ? (signed?.signedUrl ?? null) : null,
        videoUrl: asset.kind === "video" ? (signed?.signedUrl ?? null) : null,
      };
    }),
  );
}

/**
 * Sistema de aprobación, Nivel de autonomía 1 (docs/AI_AGENTS.md § niveles):
 * un `content_item` en `pending_approval` solo puede pasar a `approved` o
 * `rejected` por una decisión humana acá — nunca se auto-aprueba. `approved`
 * no programa nada automáticamente: el usuario elige la fecha a mano en
 * Calendar (`schedulePost`, `src/app/(app)/calendar/actions.ts`).
 */
export async function submitApproval(contentItemId: string, decision: "approved" | "rejected", comment?: string) {
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false as const, error: "No hay sesión activa" };

  const { data: item } = await supabase.from("content_items").select("status, brand_id").eq("id", contentItemId).single();
  if (!item) return { ok: false as const, error: "Contenido no encontrado" };
  if (item.status !== "pending_approval") {
    return { ok: false as const, error: `Este contenido no está esperando aprobación (estado actual: ${item.status})` };
  }

  const { error: approvalError } = await supabase
    .from("approvals")
    .insert({ content_item_id: contentItemId, reviewer_id: user.id, decision, comment: comment || null });
  if (approvalError) return { ok: false as const, error: approvalError.message };

  const { error: updateError } = await supabase.from("content_items").update({ status: decision }).eq("id", contentItemId);
  if (updateError) return { ok: false as const, error: updateError.message };

  // Fire-and-forget: aprender del comentario real del humano (no del
  // aprobado/rechazado solo) — nunca bloquea esta acción ni rompe el flujo si falla.
  if (comment?.trim()) {
    const { data: brand } = await supabase.from("brands").select("organization_id").eq("id", item.brand_id).single();
    if (brand) {
      void extractBrandPreference(supabase, { brandId: item.brand_id, organizationId: brand.organization_id, sourceText: comment }).catch((err) =>
        console.error("extractBrandPreference falló (no bloqueante):", err),
      );
    }
  }

  revalidatePath("/content");
  return { ok: true as const };
}

/**
 * Nivel de autonomía 2 (docs/AI_AGENTS.md § niveles): "el conjunto de
 * piezas... requiere una aprobación agregada antes de programarse" — a
 * diferencia de `submitApproval` (una decisión por content_item), esto
 * aprueba/rechaza de una sola vez todos los content_items de un mismo lote
 * (`workflow_run_id`, el plan del Director que los generó) que todavía
 * estén en `pending_approval`. Items que el QC ya rechazó individualmente
 * quedan `rejected` sin importar esta decisión — el gate de calidad nunca
 * se saltea por nivel de autonomía.
 */
export async function submitBatchApproval(workflowRunId: string, decision: "approved" | "rejected") {
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false as const, error: "No hay sesión activa" };

  const { data: items } = await supabase
    .from("content_items")
    .select("id")
    .eq("workflow_run_id", workflowRunId)
    .eq("status", "pending_approval");
  if (!items || items.length === 0) {
    return { ok: false as const, error: "No hay contenido esperando aprobación agregada en este lote" };
  }

  const { error: approvalError } = await supabase.from("approvals").insert(
    items.map((item) => ({ content_item_id: item.id, reviewer_id: user.id, decision, comment: "Aprobación agregada de lote (Nivel de autonomía 2)" })),
  );
  if (approvalError) return { ok: false as const, error: approvalError.message };

  const { error: updateError } = await supabase
    .from("content_items")
    .update({ status: decision })
    .eq("workflow_run_id", workflowRunId)
    .eq("status", "pending_approval");
  if (updateError) return { ok: false as const, error: updateError.message };

  revalidatePath("/content");
  revalidatePath("/director");
  return { ok: true as const, count: items.length };
}
