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

  return <BrandDnaForm initial={profile?.data ?? {}} brandName={brand.name} brandId={brand.id} autonomyLevel={brand.autonomy_level} />;
}
