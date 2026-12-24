"use server";

import { createClient } from "@/lib/supabase/server";
import { getCurrentBrand } from "@/lib/brand";
import { runDirectorPipeline } from "@/lib/pipelines/director-pipeline";

export async function generatePlan() {
  const brand = await getCurrentBrand();
  if (!brand) return { ok: false as const, error: "No se encontró una marca para este usuario" };

  const supabase = await createClient();
  return runDirectorPipeline(supabase, brand, "manual");
}
