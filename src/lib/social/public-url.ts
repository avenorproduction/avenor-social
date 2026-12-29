import type { AnySupabaseClient } from "@/lib/supabase/types";

// Dominio HTTPS público real, al revés de NEXT_PUBLIC_SUPABASE_URL (que
// apunta al host:puerto interno, sin TLS) — un proxy Caddy dedicado
// (EasyPanel "storage-proxy") delante de Kong, necesario porque los
// dominios HTTPS de EasyPanel no resuelven contra un servicio "compose"
// multi-contenedor (bug real documentado en docs/PROGRESS.md 2026-12-29).
// Meta/Instagram exige URLs HTTPS reales y públicas para image_url/video_url
// — a diferencia de fal.ai, no acepta data URIs.
const PUBLIC_STORAGE_DOMAIN = "https://avenor-social-cdn.2-25-120-117.sslip.io";

/**
 * Genera una URL pública HTTPS real para un archivo de Storage — mismo
 * `createSignedUrl` que ya usa el resto del proyecto, pero reescribiendo el
 * host interno al dominio público. El path/token de la firma quedan
 * intactos, solo cambia el origin.
 */
export async function getPublicAssetUrl(
  supabase: AnySupabaseClient,
  bucket: string,
  storageKey: string,
  expiresInSeconds = 3600,
): Promise<string> {
  const { data, error } = await supabase.storage.from(bucket).createSignedUrl(storageKey, expiresInSeconds);
  if (error || !data) throw new Error(`No se pudo generar una URL pública para "${storageKey}": ${error?.message ?? "sin datos"}`);
  const internal = new URL(data.signedUrl);
  return `${PUBLIC_STORAGE_DOMAIN}${internal.pathname}${internal.search}`;
}
