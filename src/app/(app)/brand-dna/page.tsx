import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getCurrentBrand } from "@/lib/brand";
import { BrandDnaForm } from "./brand-dna-form";

// Página genuinamente dinámica (depende de la cookie de sesión del
// usuario) — Cache Components (Next.js 16) necesita este opt-out explícito,
// si no se niega a prerenderizar.
export const instant = false;

export default async function BrandDnaPage() {
  const brand = await getCurrentBrand();
  if (!brand) redirect("/login");

  const supabase = await createClient();
  const { data: profile } = await supabase
    .from("brand_profiles")
    .select("data")
    .eq("brand_id", brand.id)
    .maybeSingle();

  const logoAssetId = (profile?.data as { visual?: { logoAssetId?: string | null } } | null)?.visual?.logoAssetId;
  let logoUrl: string | null = null;
  if (logoAssetId) {
    const { data: asset } = await supabase.from("brand_assets").select("storage_key").eq("id", logoAssetId).maybeSingle();
    if (asset) {
      const { data: signed } = await supabase.storage.from("brand-media").createSignedUrl(asset.storage_key, 60 * 60);
      logoUrl = signed?.signedUrl ?? null;
    }
  }

  return <BrandDnaForm initial={profile?.data ?? {}} brandName={brand.name} brandId={brand.id} autonomyLevel={brand.autonomy_level} logoUrl={logoUrl} />;
}
