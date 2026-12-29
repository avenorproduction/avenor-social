"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getCurrentBrand } from "@/lib/brand";
import { resolveConnectedSocialAccountId } from "@/lib/social/accounts";

/**
 * Fase 3 ítem 1 completo: si la marca tiene una cuenta social real
 * conectada (`social_accounts`, Settings), el post se programa con
 * `status: 'scheduled'` — el worker (`publish-scheduled-posts`, cada 5
 * minutos) lo va a publicar de verdad cuando llegue la hora. Sin cuenta
 * conectada, sigue en `pending_integration` (comportamiento previo, Fase 2
 * ítem 6) — nunca se publica nada sin una cuenta real.
 */
export async function schedulePost(contentItemId: string, scheduledAt: string) {
  const supabase = await createClient();

  const { data: item } = await supabase.from("content_items").select("status, brand_id").eq("id", contentItemId).single();
  if (!item) return { ok: false as const, error: "Contenido no encontrado" };
  if (item.status !== "approved") {
    return { ok: false as const, error: `Solo se puede programar contenido aprobado (estado actual: ${item.status})` };
  }

  const when = new Date(scheduledAt);
  if (Number.isNaN(when.getTime()) || when.getTime() <= Date.now()) {
    return { ok: false as const, error: "La fecha de programación tiene que ser real y futura" };
  }

  const socialAccountId = await resolveConnectedSocialAccountId(supabase, item.brand_id);
  const { error: insertError } = await supabase.from("scheduled_posts").insert({
    content_item_id: contentItemId,
    social_account_id: socialAccountId,
    scheduled_at: when.toISOString(),
    status: socialAccountId ? "scheduled" : "pending_integration",
  });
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
