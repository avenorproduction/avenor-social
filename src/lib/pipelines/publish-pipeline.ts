import type { AnySupabaseClient } from "@/lib/supabase/types";
import { publishToInstagram } from "@/lib/social/meta";
import { getPublicAssetUrl } from "@/lib/social/public-url";
import type { CopywriterOutput } from "@/lib/agents/types";

export type PublishScheduledPostResult = { ok: true; externalPostId: string; permalink: string | null } | { ok: false; error: string };

/**
 * Publica de verdad un `scheduled_post` en la red social conectada —
 * docs/ROADMAP.md Fase 3 ítem 1. Reusado tanto por el worker (cron real,
 * `src/worker/jobs/publish-scheduled-posts.ts`) como por una publicación
 * manual disparada desde la UI — mismo patrón que `content-pipeline.ts`.
 * Nunca publica sin una cuenta social real conectada (`social_accounts`,
 * `status = 'connected'`) — si no hay una, el post se queda en
 * `pending_integration`, nunca se simula un éxito.
 */
export async function publishScheduledPost(supabase: AnySupabaseClient, scheduledPostId: string): Promise<PublishScheduledPostResult> {
  const { data: scheduledPost } = await supabase
    .from("scheduled_posts")
    .select("id, content_item_id, social_account_id")
    .eq("id", scheduledPostId)
    .single();
  if (!scheduledPost) return { ok: false, error: "scheduled_post no encontrado" };
  if (!scheduledPost.social_account_id) return { ok: false, error: "Este post no tiene una cuenta social conectada todavía" };

  const [{ data: socialAccount }, { data: contentItem }] = await Promise.all([
    supabase.from("social_accounts").select("platform, external_account_id, access_token_encrypted, status").eq("id", scheduledPost.social_account_id).single(),
    supabase
      .from("content_items")
      .select("kind, content_versions(version_number, copy, content_assets(kind, storage_key))")
      .eq("id", scheduledPost.content_item_id)
      .single(),
  ]);

  if (!socialAccount || socialAccount.status !== "connected" || !socialAccount.access_token_encrypted) {
    return { ok: false, error: "La cuenta social no está conectada" };
  }
  if (socialAccount.platform !== "instagram") return { ok: false, error: `Plataforma "${socialAccount.platform}" todavía no soportada` };
  if (!contentItem) return { ok: false, error: "content_item no encontrado" };
  if (contentItem.kind === "carousel") return { ok: false, error: "Publicar carruseles todavía no está implementado" };

  type VersionRow = { version_number: number; copy: CopywriterOutput; content_assets?: { kind: string; storage_key: string }[] };
  const versions = (contentItem.content_versions ?? []) as VersionRow[];
  const latestVersion = [...versions].sort((a, b) => b.version_number - a.version_number)[0];
  const asset = latestVersion?.content_assets?.[0];
  if (!latestVersion || !asset) return { ok: false, error: "No hay un diseño generado para este post" };

  let mediaUrl: string;
  try {
    mediaUrl = await getPublicAssetUrl(supabase, "content-assets", asset.storage_key);
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }

  const caption = [latestVersion.copy.caption, latestVersion.copy.cta, (latestVersion.copy.hashtags ?? []).join(" ")].filter(Boolean).join("\n\n");
  const mediaType = contentItem.kind as "post" | "story" | "reel";

  const { count: attemptsSoFar } = await supabase
    .from("publication_attempts")
    .select("id", { count: "exact", head: true })
    .eq("scheduled_post_id", scheduledPostId);
  const attemptNumber = (attemptsSoFar ?? 0) + 1;

  try {
    const result = await publishToInstagram({
      igBusinessAccountId: socialAccount.external_account_id,
      accessToken: socialAccount.access_token_encrypted,
      caption,
      mediaType,
      ...(asset.kind === "video" ? { videoUrl: mediaUrl } : { imageUrl: mediaUrl }),
    });

    await supabase.from("publication_attempts").insert({
      scheduled_post_id: scheduledPostId,
      attempt_number: attemptNumber,
      status: "succeeded",
      external_post_id: result.externalPostId,
    });
    await supabase.from("scheduled_posts").update({ status: "published" }).eq("id", scheduledPostId);
    await supabase.from("content_items").update({ status: "published" }).eq("id", scheduledPost.content_item_id);

    return { ok: true, externalPostId: result.externalPostId, permalink: result.permalink };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    await supabase.from("publication_attempts").insert({
      scheduled_post_id: scheduledPostId,
      attempt_number: attemptNumber,
      status: "failed",
      error: message,
    });
    await supabase.from("scheduled_posts").update({ status: "failed" }).eq("id", scheduledPostId);
    await supabase.from("content_items").update({ status: "approved" }).eq("id", scheduledPost.content_item_id);
    return { ok: false, error: message };
  }
}
