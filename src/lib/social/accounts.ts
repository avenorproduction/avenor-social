import type { AnySupabaseClient } from "@/lib/supabase/types";

/**
 * Busca una cuenta social conectada para la marca — hoy solo Instagram
 * importa (único adaptador real, `src/lib/social/meta.ts`). Si no hay
 * ninguna, el llamador cae al flujo `pending_integration` existente — nunca
 * se inventa una cuenta ni se publica sin una real.
 */
export async function resolveConnectedSocialAccountId(supabase: AnySupabaseClient, brandId: string, platform = "instagram"): Promise<string | null> {
  const { data } = await supabase
    .from("social_accounts")
    .select("id")
    .eq("brand_id", brandId)
    .eq("platform", platform)
    .eq("status", "connected")
    .order("connected_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  return data?.id ?? null;
}
