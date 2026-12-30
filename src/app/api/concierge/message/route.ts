import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { getCurrentBrand } from "@/lib/brand";
import { getCreditBalance } from "@/lib/billing/credits";
import { getRecentAgentRuns } from "@/lib/activity";
import { listScheduledPosts } from "@/app/(app)/calendar/actions";
import { runConciergeTurn, type ConciergeStoredMessage, type ConciergeToolExchange } from "@/lib/agents/concierge";
import type { AnySupabaseClient } from "@/lib/supabase/types";

const bodySchema = z.object({ text: z.string().min(1).max(4000).nullable(), attachmentId: z.string().uuid().optional() });

const PROACTIVE_STALE_MS = 6 * 60 * 60 * 1000;

async function resolveStorageKey(supabase: AnySupabaseClient, contentItemId: string): Promise<{ storageKey: string; kind: string } | null> {
  const { data } = await supabase
    .from("content_versions")
    .select("version_number, content_assets(storage_key, kind)")
    .eq("content_item_id", contentItemId)
    .order("version_number", { ascending: false })
    .limit(1);
  const asset = (data?.[0]?.content_assets as { storage_key: string; kind: string }[] | undefined)?.[0];
  return asset ? { storageKey: asset.storage_key, kind: asset.kind } : null;
}

/** Contexto real para el saludo proactivo — docs/PROGRESS.md 2026-12-29 § Concierge. Reusa funciones ya existentes, cero queries nuevas inventadas. */
async function buildProactiveContext(supabase: AnySupabaseClient, brand: { id: string; organization_id: string }): Promise<string> {
  const [pendingApprovalRes, lastPublishedRes, scheduled, creditBalance, recentRuns] = await Promise.all([
    supabase.from("content_items").select("id", { count: "exact", head: true }).eq("brand_id", brand.id).eq("status", "pending_approval"),
    supabase
      .from("scheduled_posts")
      .select("scheduled_at, content_items!inner(brand_id)")
      .eq("content_items.brand_id", brand.id)
      .eq("status", "published")
      .order("scheduled_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
    listScheduledPosts(),
    getCreditBalance(supabase, brand.organization_id),
    getRecentAgentRuns(brand.id, 10),
  ]);

  const pendingApproval = pendingApprovalRes.count ?? 0;
  const lastPublishedAt = lastPublishedRes.data?.scheduled_at;
  const daysSinceLastPost = lastPublishedAt ? Math.floor((Date.now() - new Date(lastPublishedAt).getTime()) / 86_400_000) : null;
  const upcoming = scheduled.filter((s) => new Date(s.scheduledAt).getTime() > Date.now());
  const recentFailures = recentRuns.filter((r) => r.status === "failed");

  return `Contexto real al abrir esta conversación (no se lo repitas literalmente al usuario, usalo para saludar con información concreta — nunca texto genérico):
- Contenido esperando aprobación: ${pendingApproval}
- Última publicación real: ${daysSinceLastPost !== null ? `hace ${daysSinceLastPost} día(s)` : "nunca se publicó nada todavía"}
- Publicaciones programadas a futuro: ${upcoming.length}
- Saldo de crédito de IA: $${creditBalance.toFixed(2)}
- Corridas de agentes fallidas recientes: ${recentFailures.length > 0 ? recentFailures.length : "ninguna"}

Si hay algo claramente accionable ahí (aprobaciones pendientes, muchos días sin publicar, crédito bajo, fallas recientes), abrí la conversación mencionándolo concretamente. Si todo está en orden, un saludo breve alcanza — no inventes urgencia que no existe.`;
}

export async function POST(request: Request) {
  const brand = await getCurrentBrand();
  if (!brand) return NextResponse.json({ ok: false, error: "No se encontró una marca para este usuario" }, { status: 401 });

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ ok: false, error: "No hay sesión activa" }, { status: 401 });

  const parsed = bodySchema.safeParse(await request.json());
  if (!parsed.success) return NextResponse.json({ ok: false, error: "Mensaje inválido" }, { status: 400 });
  const userText = parsed.data.text;

  // Se valida que el adjunto exista y pertenezca a esta marca ANTES de
  // guardarlo — se persiste estructurado (attachment_id), nunca mezclado en
  // el texto visible, para que la referencia sobreviva a turnos futuros
  // (bug real encontrado en uso, ver concierge.ts "annotateWithAttachment").
  let validAttachmentId: string | null = null;
  if (parsed.data.attachmentId) {
    const { data: attachment } = await supabase.from("chat_attachments").select("id").eq("id", parsed.data.attachmentId).eq("brand_id", brand.id).maybeSingle();
    validAttachmentId = attachment?.id ?? null;
  }

  const { data: historyRows } = await supabase
    .from("concierge_messages")
    .select("role, content, tool_blocks, attachment_id, created_at")
    .eq("brand_id", brand.id)
    .order("created_at", { ascending: true })
    .limit(40);

  const history: ConciergeStoredMessage[] = (historyRows ?? []).map((row) => ({
    role: row.role as "user" | "assistant",
    content: row.content,
    toolExchanges: row.tool_blocks as ConciergeToolExchange[] | null,
    attachmentId: row.attachment_id as string | null,
  }));

  const lastRow = historyRows?.[historyRows.length - 1];
  const isStale = !lastRow || Date.now() - new Date(lastRow.created_at).getTime() > PROACTIVE_STALE_MS;
  const proactiveContext = userText === null && isStale ? await buildProactiveContext(supabase, brand) : undefined;

  const result = await runConciergeTurn(supabase, brand, history, userText, validAttachmentId, proactiveContext);
  if (!result.ok) return NextResponse.json(result);

  if (userText !== null) {
    await supabase.from("concierge_messages").insert({ brand_id: brand.id, role: "user", content: userText, attachment_id: validAttachmentId, created_by: user.id });
  }

  const resolvedRichResults = (
    await Promise.all(
      result.richResults.map(async (r) => {
        const resolved = await resolveStorageKey(supabase, r.contentItemId);
        return resolved ? { type: r.type, contentItemId: r.contentItemId, storageKey: resolved.storageKey } : null;
      }),
    )
  ).filter((r): r is { type: "image" | "video"; contentItemId: string; storageKey: string } => r !== null);

  await supabase.from("concierge_messages").insert({
    brand_id: brand.id,
    role: "assistant",
    content: result.assistantText,
    tool_blocks: result.toolExchanges.length > 0 ? (result.toolExchanges as never) : null,
    rich_results: resolvedRichResults.length > 0 ? (resolvedRichResults as never) : null,
    cost_usd: result.costUsd,
    created_by: null,
  });

  // La respuesta inmediata al cliente usa las URLs firmadas ya calculadas en
  // este mismo turno — no hace falta re-firmar de nuevo recién generadas.
  return NextResponse.json({ ok: true, assistantText: result.assistantText, richResults: result.richResults });
}
