import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getCurrentBrand } from "@/lib/brand";

/**
 * Subida de una foto adjuntada en el chat del Concierge — mismo patrón ya
 * probado en `uploadBrandItemMedia` (catalog/actions.ts): Server-side,
 * bucket privado "brand-media", key con brand_id como primer segmento (la
 * RLS de storage.objects ya cubre esto, cero cambios de policy). A
 * diferencia de esa función, esto no está atado a un ítem del catálogo —
 * se guarda en `chat_attachments`.
 */
export async function POST(request: Request) {
  const brand = await getCurrentBrand();
  if (!brand) return NextResponse.json({ ok: false, error: "No se encontró una marca para este usuario" }, { status: 401 });

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ ok: false, error: "No hay sesión activa" }, { status: 401 });

  const formData = await request.formData();
  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) return NextResponse.json({ ok: false, error: "No se recibió ningún archivo" }, { status: 400 });
  if (!file.type.startsWith("image/")) return NextResponse.json({ ok: false, error: "Solo se aceptan imágenes" }, { status: 400 });

  const ext = file.name.split(".").pop() || "jpg";
  const storageKey = `${brand.id}/chat/${crypto.randomUUID()}.${ext}`;
  const { error: uploadError } = await supabase.storage.from("brand-media").upload(storageKey, file, { contentType: file.type });
  if (uploadError) return NextResponse.json({ ok: false, error: uploadError.message }, { status: 500 });

  const { data: attachment, error: insertError } = await supabase
    .from("chat_attachments")
    .insert({ brand_id: brand.id, storage_key: storageKey, created_by: user.id })
    .select("id")
    .single();
  if (insertError || !attachment) return NextResponse.json({ ok: false, error: insertError?.message ?? "No se pudo registrar el adjunto" }, { status: 500 });

  return NextResponse.json({ ok: true, attachmentId: attachment.id });
}
