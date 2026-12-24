"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getCurrentBrand } from "@/lib/brand";

/**
 * Fase 2 ítem 6 — "Calendario + programación interna (sin publicar a una
 * red real todavía)" (docs/ROADMAP.md). scheduled_posts.social_account_id
 * es nullable desde la migración 20261222000500: estas filas quedan en
 * status 'pending_integration' hasta que exista una cuenta social real
 * conectada (adaptador de Meta, Fase 3) — no se publica nada acá, solo se
 * reserva una fecha/hora real en la base.
 */
export async function schedulePost(contentItemId: string, scheduledAt: string) {
  const supabase = await createClient();

  const { data: item } = await supabase.from("content_items").select("status").eq("id", contentItemId).single();
  if (!item) return { ok: false as const, error: "Contenido no encontrado" };
  if (item.status !== "approved") {
    return { ok: false as const, error: `Solo se puede programar contenido aprobado (estado actual: ${item.status})` };
  }

  const when = new Date(scheduledAt);
  if (Number.isNaN(when.getTime()) || when.getTime() <= Date.now()) {
    return { ok: false as const, error: "La fecha de programación tiene que ser real y futura" };
  }

  const { error: insertError } = await supabase
    .from("scheduled_posts")
    .insert({ content_item_id: contentItemId, social_account_id: null, scheduled_at: when.toISOString(), status: "pending_integration" });
  if (insertError) return { ok: false as const, error: insertError.message };

  const { error: updateError } = await supabase.from("content_items").update({ status: "scheduled" }).eq("id", contentItemId);
  if (updateError) return { ok: false as const, error: updateError.message };

  revalidatePath("/content");
  revalidatePath("/calendar");
  return { ok: true as const };
}

export async function cancelScheduledPost(scheduledPostId: string, contentItemId: string) {
  const supabase = await createClient();
  const { error: deleteError } = await supabase.from("scheduled_posts").delete().eq("id", scheduledPostId);
  if (deleteError) return { ok: false as const, error: deleteError.message };

  const { error: updateError } = await supabase.from("content_items").update({ status: "approved" }).eq("id", contentItemId);
  if (updateError) return { ok: false as const, error: updateError.message };

  revalidatePath("/content");
  revalidatePath("/calendar");
  return { ok: true as const };
}

export async function listScheduledPosts() {
  const brand = await getCurrentBrand();
  if (!brand) return [];
  const supabase = await createClient();
  const { data } = await supabase
    .from("scheduled_posts")
    .select("id, scheduled_at, status, content_item_id, content_items!inner(brand_id, content_versions(copy, version_number, content_assets(storage_key)))")
    .eq("content_items.brand_id", brand.id)
    .order("scheduled_at", { ascending: true });
  if (!data) return [];

  return Promise.all(
    data.map(async (row) => {
      const contentItem = row.content_items as unknown as { content_versions?: { copy: { title?: string }; content_assets?: { storage_key: string }[] }[] };
      const latestVersion = contentItem.content_versions?.[0];
      const storageKey = latestVersion?.content_assets?.[0]?.storage_key;
      const title = latestVersion?.copy?.title ?? "(sin título)";
      let imageUrl: string | null = null;
      if (storageKey) {
        const { data: signed } = await supabase.storage.from("content-assets").createSignedUrl(storageKey, 60 * 60);
        imageUrl = signed?.signedUrl ?? null;
      }
      return { id: row.id, scheduledAt: row.scheduled_at, status: row.status, contentItemId: row.content_item_id, title, imageUrl };
    }),
  );
}
