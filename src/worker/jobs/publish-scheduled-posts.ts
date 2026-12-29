import { createServiceRoleClient } from "@/lib/supabase/service-role";
import { publishScheduledPost } from "@/lib/pipelines/publish-pipeline";

/**
 * Publicación real recurrente — docs/ROADMAP.md Fase 3 ítem 1. Corre cada
 * 5 minutos (src/worker/index.ts) buscando `scheduled_posts` reales cuya
 * hora ya llegó y que tienen una cuenta social conectada — los que siguen
 * en `pending_integration` (sin cuenta conectada) se ignoran acá, no se
 * simulan.
 */
export async function runPublishScheduledPostsJob() {
  const supabase = createServiceRoleClient();

  const { data: duePosts, error } = await supabase
    .from("scheduled_posts")
    .select("id")
    .eq("status", "scheduled")
    .lte("scheduled_at", new Date().toISOString());
  if (error) {
    console.error("[publish-scheduled-posts] no se pudo leer scheduled_posts:", error.message);
    return { published: 0, failed: 0 };
  }

  let published = 0;
  let failed = 0;
  for (const post of duePosts ?? []) {
    const result = await publishScheduledPost(supabase, post.id);
    if (result.ok) {
      console.log(`[publish-scheduled-posts] ${post.id}: publicado de verdad (${result.externalPostId})`);
      published++;
    } else {
      console.error(`[publish-scheduled-posts] ${post.id}: FALLÓ — ${result.error}`);
      failed++;
    }
  }

  console.log(`[publish-scheduled-posts] listo: ${published} publicados, ${failed} fallidos`);
  return { published, failed };
}
