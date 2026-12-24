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
