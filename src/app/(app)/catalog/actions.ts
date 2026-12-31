"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getCurrentBrand } from "@/lib/brand";
import type { OperationType } from "./constants";

export type BrandItemAttributes = {
  description?: string;
  price?: string;
  location?: string;
  // Campos reales para la grilla de datos duros del flyer (docs/PROGRESS.md
  // 2026-12-30 "banco de estilos") — todos opcionales a propósito: si la
  // marca no los carga, esa parte del flyer simplemente no se dibuja, nunca
  // se inventa (docs/PRODUCT_SPEC.md "nunca inventar información faltante").
  operationType?: OperationType;
  surface?: string; // ej. "85 m²" — label libre, no se fuerza a separar unidad/número
  rooms?: string; // ej. "2 Dorm."
  bathrooms?: string; // ej. "2 Baños"
  differentiator?: string; // ej. "Cochera", "Balcón terraza", "Apto crédito"
};

export async function listBrandItems() {
  const brand = await getCurrentBrand();
  if (!brand) return [];
  const supabase = await createClient();
  const { data } = await supabase
    .from("brand_items")
    .select("id, item_type, title, attributes, status, created_at, brand_item_media(id, storage_key, kind, label)")
    .eq("brand_id", brand.id)
    .order("created_at", { ascending: false });
  if (!data) return [];

  // URLs firmadas acá (no se guardan: storage_key es lo persistente) —
  // mismo patrón que content-assets en listRecentContent().
  return Promise.all(
    data.map(async (item) => {
      const media = (item.brand_item_media as unknown as { id: string; storage_key: string; kind: string; label: string | null }[]) ?? [];
      const mediaWithUrls = await Promise.all(
        media.map(async (m) => {
          const { data: signed } = await supabase.storage.from("brand-media").createSignedUrl(m.storage_key, 60 * 60);
          return { id: m.id, kind: m.kind, storageKey: m.storage_key, label: m.label, url: signed?.signedUrl ?? null };
        }),
      );
      return { ...item, media: mediaWithUrls };
    }),
  );
}

/**
 * Fotos reales por ítem del catálogo (Fase 2 ítem 4, cerrada ahora que el
 * Video Producer las necesita — antes `brand_item_media` existía en el
 * schema sin ninguna UI de carga). Solo imágenes por ahora: es lo que
 * necesita Kling como `start_image_url` para animar algo real.
 */
export async function uploadBrandItemMedia(brandItemId: string, formData: FormData) {
  const brand = await getCurrentBrand();
  if (!brand) return { ok: false as const, error: "No se encontró una marca para este usuario" };

  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) return { ok: false as const, error: "No se recibió ningún archivo" };
  if (!file.type.startsWith("image/")) return { ok: false as const, error: "Solo se aceptan imágenes por ahora" };
  const label = formData.get("label");
  const labelValue = typeof label === "string" && label.trim() ? label.trim() : null;

  const supabase = await createClient();
  const { data: item } = await supabase.from("brand_items").select("id").eq("id", brandItemId).eq("brand_id", brand.id).maybeSingle();
  if (!item) return { ok: false as const, error: "El ítem no existe o no pertenece a esta marca" };

  const ext = file.name.split(".").pop() || "jpg";
  const storageKey = `${brand.id}/${brandItemId}/${crypto.randomUUID()}.${ext}`;
  const { error: uploadError } = await supabase.storage.from("brand-media").upload(storageKey, file, { contentType: file.type });
  if (uploadError) return { ok: false as const, error: uploadError.message };

  const { error: insertError } = await supabase
    .from("brand_item_media")
    .insert({ brand_item_id: brandItemId, kind: "photo", storage_key: storageKey, label: labelValue });
  if (insertError) return { ok: false as const, error: insertError.message };

  revalidatePath("/catalog");
  return { ok: true as const };
}

export async function deleteBrandItemMedia(mediaId: string, storageKey: string) {
  const supabase = await createClient();
  await supabase.storage.from("brand-media").remove([storageKey]);
  const { error } = await supabase.from("brand_item_media").delete().eq("id", mediaId);
  if (error) return { ok: false as const, error: error.message };
  revalidatePath("/catalog");
  return { ok: true as const };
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
