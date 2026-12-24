"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getCurrentBrand } from "@/lib/brand";

export type BrandItemAttributes = {
  description?: string;
  price?: string;
  location?: string;
};

export async function listBrandItems() {
  const brand = await getCurrentBrand();
  if (!brand) return [];
  const supabase = await createClient();
  const { data } = await supabase
    .from("brand_items")
    .select("id, item_type, title, attributes, status, created_at")
    .eq("brand_id", brand.id)
    .order("created_at", { ascending: false });
  return data ?? [];
}

export async function createBrandItem(input: {
  itemType: "product" | "property";
  title: string;
  attributes: BrandItemAttributes;
}) {
  const brand = await getCurrentBrand();
  if (!brand) return { ok: false as const, error: "No se encontró una marca para este usuario" };
  if (!input.title.trim()) return { ok: false as const, error: "El título es obligatorio" };

  const supabase = await createClient();
  const { error } = await supabase.from("brand_items").insert({
    brand_id: brand.id,
    item_type: input.itemType,
    title: input.title.trim(),
    attributes: input.attributes,
  });
  if (error) return { ok: false as const, error: error.message };

  revalidatePath("/catalog");
  return { ok: true as const };
}

export async function updateBrandItemStatus(id: string, status: "active" | "sold" | "unavailable") {
  const supabase = await createClient();
  const { error } = await supabase.from("brand_items").update({ status }).eq("id", id);
  if (error) return { ok: false as const, error: error.message };
  revalidatePath("/catalog");
  revalidatePath("/content");
  return { ok: true as const };
}
