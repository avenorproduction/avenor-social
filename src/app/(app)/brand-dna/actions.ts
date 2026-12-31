"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getCurrentBrand } from "@/lib/brand";
import { brandDnaSchema } from "@/lib/schemas/brand-dna";

export async function saveBrandDna(input: unknown) {
  const parsed = brandDnaSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false as const, error: parsed.error.issues.map((i) => i.message).join(", ") };
  }

  const brand = await getCurrentBrand();
  if (!brand) return { ok: false as const, error: "No se encontró una marca para este usuario" };

  const supabase = await createClient();

  // Guarda el perfil vigente y, aparte, una versión — docs/DATABASE.md
  // "brand_profile_versions: cada edición... crea una versión". RLS ya
  // restringe esto a miembros de la organización de esta marca.
  const { data: profile, error: upsertError } = await supabase
    .from("brand_profiles")
    .upsert({ brand_id: brand.id, data: parsed.data, updated_at: new Date().toISOString() }, { onConflict: "brand_id" })
    .select("id")
    .single();
  if (upsertError) return { ok: false as const, error: upsertError.message };

  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { error: versionError } = await supabase.from("brand_profile_versions").insert({
    brand_profile_id: profile.id,
    data: parsed.data,
    created_by: user?.id ?? null,
    reason: "manual_edit",
  });
  if (versionError) return { ok: false as const, error: versionError.message };

  // `brands.industry` es la columna estructural real (sin un enum cerrado
  // desde 2026-12-24 — SaaS genérico por rubro); se mantiene sincronizada
  // con lo que el usuario carga acá, en `brand_profiles.data.industry`.
  const { error: industryError } = await supabase.from("brands").update({ industry: parsed.data.industry }).eq("id", brand.id);
  if (industryError) return { ok: false as const, error: industryError.message };

  revalidatePath("/brand-dna");
  return { ok: true as const };
}

/**
 * Logo real de la marca — `brand_assets` (kind: 'logo') y
 * `brand_profiles.data.visual.logoAssetId` existían en el schema desde el
 * día 0 sin ninguna UI que los usara (docs/PROGRESS.md 2026-12-30). Mismo
 * patrón ya probado de `uploadBrandItemMedia` (catalog/actions.ts): Server
 * Action recibe FormData, sube a Storage, inserta una fila — acá sin
 * concepto de brand_item_id, y actualizando el perfil para que apunte al
 * nuevo asset.
 */
export async function uploadBrandLogo(formData: FormData) {
  const brand = await getCurrentBrand();
  if (!brand) return { ok: false as const, error: "No se encontró una marca para este usuario" };

  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) return { ok: false as const, error: "No se recibió ningún archivo" };
  if (!file.type.startsWith("image/")) return { ok: false as const, error: "Solo se aceptan imágenes" };

  const supabase = await createClient();
  const ext = file.name.split(".").pop() || "png";
  const storageKey = `${brand.id}/logo/${crypto.randomUUID()}.${ext}`;
  const { error: uploadError } = await supabase.storage.from("brand-media").upload(storageKey, file, { contentType: file.type });
  if (uploadError) return { ok: false as const, error: uploadError.message };

  const { data: asset, error: insertError } = await supabase.from("brand_assets").insert({ brand_id: brand.id, kind: "logo", storage_key: storageKey }).select("id").single();
  if (insertError || !asset) return { ok: false as const, error: insertError?.message ?? "No se pudo registrar el logo" };

  const { data: profile } = await supabase.from("brand_profiles").select("data").eq("brand_id", brand.id).maybeSingle();
  const currentData = (profile?.data as Record<string, unknown>) ?? {};
  const currentVisual = (currentData.visual as Record<string, unknown>) ?? {};
  const newData = { ...currentData, visual: { ...currentVisual, logoAssetId: asset.id } };
  const { error: updateError } = await supabase
    .from("brand_profiles")
    .upsert({ brand_id: brand.id, data: newData, updated_at: new Date().toISOString() }, { onConflict: "brand_id" });
  if (updateError) return { ok: false as const, error: updateError.message };

  revalidatePath("/brand-dna");
  return { ok: true as const };
}

/**
 * Nivel de autonomía (docs/AI_AGENTS.md § niveles) — vive en `brands`, no en
 * `brand_profiles.data`, porque es configuración operativa de la marca, no
 * parte de su identidad/BrandDNA.
 */
export async function updateAutonomyLevel(level: 1 | 2 | 3) {
  const brand = await getCurrentBrand();
  if (!brand) return { ok: false as const, error: "No se encontró una marca para este usuario" };

  const supabase = await createClient();
  const { error } = await supabase.from("brands").update({ autonomy_level: level }).eq("id", brand.id);
  if (error) return { ok: false as const, error: error.message };

  revalidatePath("/brand-dna");
  revalidatePath("/director");
  return { ok: true as const };
}
