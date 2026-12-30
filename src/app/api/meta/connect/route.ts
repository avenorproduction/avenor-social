import { NextResponse, type NextRequest } from "next/server";
import { randomBytes } from "node:crypto";
import { getCurrentBrand } from "@/lib/brand";

// Mismos 5 permisos reales confirmados a mano con un post real publicado
// (docs/PROGRESS.md 2026-12-29) — nunca se le pide al usuario un token,
// el intercambio code->token pasa server-to-server en el callback.
const SCOPES = "business_management,instagram_basic,instagram_content_publish,pages_read_engagement,pages_show_list";

// "ig_" al frente del state distingue este flujo en el callback (misma redirect_uri
// registrada para los dos) — ver api/meta/callback/route.ts.
export async function GET(request: NextRequest) {
  const brand = await getCurrentBrand();
  if (!brand) return NextResponse.redirect(new URL("/login", process.env.NEXT_PUBLIC_SITE_URL));

  const viaInstagram = request.nextUrl.searchParams.get("via") === "instagram";
  const rawState = randomBytes(16).toString("hex");
  const state = viaInstagram ? `ig_${rawState}` : rawState;
  // request.url no es confiable detrás del proxy de EasyPanel (terminó resolviendo
  // "localhost:3000" en producción aunque se entre por avenorsocial.com, confirmado
  // a mano 2026-12-29) — se arma siempre contra el dominio canónico fijo.
  const redirectUri = new URL("/api/meta/callback", process.env.NEXT_PUBLIC_SITE_URL).toString();
  const authUrl = new URL("https://www.facebook.com/v27.0/dialog/oauth");
  authUrl.searchParams.set("client_id", process.env.META_APP_ID!);
  authUrl.searchParams.set("redirect_uri", redirectUri);
  authUrl.searchParams.set("response_type", "code");
  authUrl.searchParams.set("state", state);
  if (viaInstagram) {
    // La config ya define los permisos — sin "scope" (docs: instagram-api-with-unified-login/authentication).
    authUrl.searchParams.set("config_id", process.env.META_IG_LOGIN_CONFIG_ID!);
  } else {
    authUrl.searchParams.set("scope", SCOPES);
  }

  const response = NextResponse.redirect(authUrl);
  response.cookies.set("meta_oauth_state", state, { httpOnly: true, maxAge: 600, path: "/", sameSite: "lax" });
  return response;
}
