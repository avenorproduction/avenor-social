import { NextResponse, type NextRequest } from "next/server";
import { getCurrentBrand } from "@/lib/brand";
import { createClient } from "@/lib/supabase/server";

const GRAPH_API_VERSION = "v27.0";

type FacebookPage = { id: string; access_token: string };

/**
 * Callback real de "Conectar con Instagram" — docs/PROGRESS.md 2026-12-29.
 * Todo el intercambio code→token→token de larga duración→token de Página
 * pasa acá server-to-server; el usuario nunca ve ni copia un token. Mismo
 * mecanismo confirmado a mano antes de codear (post real publicado en
 * @avenorsocial).
 */
export async function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get("code");
  const state = request.nextUrl.searchParams.get("state");
  const metaError = request.nextUrl.searchParams.get("error_description") ?? request.nextUrl.searchParams.get("error");
  const expectedState = request.cookies.get("meta_oauth_state")?.value;

  const settingsUrl = new URL("/settings", request.url);

  if (metaError) {
    settingsUrl.searchParams.set("meta_error", metaError);
    return NextResponse.redirect(settingsUrl);
  }
  if (!code || !state || !expectedState || state !== expectedState) {
    settingsUrl.searchParams.set("meta_error", "El estado de la conexión no es válido o expiró — probá de nuevo.");
    return NextResponse.redirect(settingsUrl);
  }

  const brand = await getCurrentBrand();
  if (!brand) return NextResponse.redirect(new URL("/login", request.url));

  const redirectUri = new URL("/api/meta/callback", request.url).toString();

  try {
    const shortLivedRes = await fetch(
      `https://graph.facebook.com/${GRAPH_API_VERSION}/oauth/access_token?` +
        new URLSearchParams({ client_id: process.env.META_APP_ID!, client_secret: process.env.META_APP_SECRET!, redirect_uri: redirectUri, code }),
    );
    const shortLived = (await shortLivedRes.json()) as { access_token?: string; error?: { message: string } };
    if (!shortLived.access_token) throw new Error(shortLived.error?.message ?? "Meta no devolvió un token de acceso");

    const longLivedRes = await fetch(
      `https://graph.facebook.com/${GRAPH_API_VERSION}/oauth/access_token?` +
        new URLSearchParams({ grant_type: "fb_exchange_token", client_id: process.env.META_APP_ID!, client_secret: process.env.META_APP_SECRET!, fb_exchange_token: shortLived.access_token }),
    );
    const longLived = (await longLivedRes.json()) as { access_token?: string; error?: { message: string } };
    if (!longLived.access_token) throw new Error(longLived.error?.message ?? "No se pudo obtener el token de larga duración");

    const accountsRes = await fetch(`https://graph.facebook.com/${GRAPH_API_VERSION}/me/accounts?access_token=${longLived.access_token}`);
    const accountsData = (await accountsRes.json()) as { data?: FacebookPage[]; error?: { message: string } };
    const pages = accountsData.data ?? [];
    if (pages.length === 0) throw new Error(accountsData.error?.message ?? "No se encontró ninguna Página de Facebook conectada a tu cuenta");

    const supabase = await createClient();
    let connectedCount = 0;
    for (const page of pages) {
      const igRes = await fetch(`https://graph.facebook.com/${GRAPH_API_VERSION}/${page.id}?fields=instagram_business_account&access_token=${page.access_token}`);
      const igData = (await igRes.json()) as { instagram_business_account?: { id: string } };
      const igAccountId = igData.instagram_business_account?.id;
      if (!igAccountId) continue; // esta Página no tiene una cuenta de Instagram Business conectada

      await supabase.from("social_accounts").insert({
        brand_id: brand.id,
        platform: "instagram",
        external_account_id: igAccountId,
        access_token_encrypted: page.access_token,
        status: "connected",
      });
      connectedCount++;
    }
    if (connectedCount === 0) throw new Error("Ninguna de tus Páginas de Facebook tiene una cuenta de Instagram Business conectada todavía.");

    settingsUrl.searchParams.set("meta_connected", String(connectedCount));
  } catch (err) {
    settingsUrl.searchParams.set("meta_error", err instanceof Error ? err.message : String(err));
  }

  const response = NextResponse.redirect(settingsUrl);
  response.cookies.delete("meta_oauth_state");
  return response;
}
