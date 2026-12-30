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

  // request.url no es confiable detrás del proxy de EasyPanel — dominio canónico fijo.
  const settingsUrl = new URL("/settings", process.env.NEXT_PUBLIC_SITE_URL);

  if (metaError) {
    settingsUrl.searchParams.set("meta_error", metaError);
    return NextResponse.redirect(settingsUrl);
  }
  if (!code || !state || !expectedState || state !== expectedState) {
    settingsUrl.searchParams.set("meta_error", "El estado de la conexión no es válido o expiró — probá de nuevo.");
    return NextResponse.redirect(settingsUrl);
  }

  const brand = await getCurrentBrand();
  if (!brand) return NextResponse.redirect(new URL("/login", process.env.NEXT_PUBLIC_SITE_URL));

  if (state.startsWith("ig_")) {
    try {
      // request.url no es confiable detrás del proxy de EasyPanel — dominio canónico fijo.
      const igRedirectUri = new URL("/api/meta/callback", process.env.NEXT_PUBLIC_SITE_URL).toString();
      const connectedCount = await connectViaInstagramUnifiedLogin(code, igRedirectUri, brand.id);
      settingsUrl.searchParams.set("meta_connected", String(connectedCount));
    } catch (err) {
      settingsUrl.searchParams.set("meta_error", err instanceof Error ? err.message : String(err));
    }
    const igResponse = NextResponse.redirect(settingsUrl);
    igResponse.cookies.delete("meta_oauth_state");
    return igResponse;
  }

  // request.url no es confiable detrás del proxy de EasyPanel — dominio canónico fijo.
  const redirectUri = new URL("/api/meta/callback", process.env.NEXT_PUBLIC_SITE_URL).toString();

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

/**
 * "API de Instagram (inicio de sesión unificado)" — conecta cuentas de Instagram
 * Business/Creator sin pasar por una Página de Facebook (docs/PROGRESS.md 2026-12-29).
 * Un solo intercambio de código (sin paso de "larga duración": el token de sistema
 * de esta configuración tiene caducidad "Nunca") y las cuentas se listan directo,
 * sin Páginas de por medio. Fuente: developers.facebook.com/documentation/instagram-platform/instagram-api-with-unified-login/authentication
 */
async function connectViaInstagramUnifiedLogin(code: string, redirectUri: string, brandId: string): Promise<number> {
  const tokenRes = await fetch(
    `https://graph.facebook.com/${GRAPH_API_VERSION}/oauth/access_token?` +
      new URLSearchParams({ client_id: process.env.META_APP_ID!, client_secret: process.env.META_APP_SECRET!, redirect_uri: redirectUri, code }),
  );
  const token = (await tokenRes.json()) as { access_token?: string; error?: { message: string } };
  if (!token.access_token) throw new Error(token.error?.message ?? "Meta no devolvió un token de acceso");

  const accountsRes = await fetch(
    `https://graph.facebook.com/${GRAPH_API_VERSION}/me/assigned_instagram_accounts?fields=id,username&access_token=${token.access_token}`,
  );
  const accountsData = (await accountsRes.json()) as { data?: { id: string; username?: string }[]; error?: { message: string } };
  const accounts = accountsData.data ?? [];
  if (accounts.length === 0) throw new Error(accountsData.error?.message ?? "No se encontró ninguna cuenta de Instagram Business conectada a tu Portfolio empresarial.");

  const supabase = await createClient();
  let connectedCount = 0;
  for (const account of accounts) {
    await supabase.from("social_accounts").insert({
      brand_id: brandId,
      platform: "instagram",
      external_account_id: account.id,
      access_token_encrypted: token.access_token,
      status: "connected",
    });
    connectedCount++;
  }
  return connectedCount;
}
