import { createClient } from "@/lib/supabase/server";

/**
 * La marca "actual" del usuario — MVP de un solo tenant por usuario (ver
 * migración new_user_provisioning): toma la primera marca a la que el
 * usuario tiene membership. Cuando el plan Business permita varias marcas,
 * esto pasa a necesitar selección explícita (cookie/param), no antes.
 */
export async function getCurrentBrand() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const { data: membership } = await supabase
    .from("memberships")
    .select("organization_id")
    .eq("user_id", user.id)
    .limit(1)
    .maybeSingle();
  if (!membership) return null;

  const { data: brand } = await supabase
    .from("brands")
    .select("id, name, industry, autonomy_level, organization_id")
    .eq("organization_id", membership.organization_id)
    .limit(1)
    .maybeSingle();

  return brand;
}
