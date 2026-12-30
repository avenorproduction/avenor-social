import { NextResponse, type NextRequest } from "next/server";
import { randomBytes } from "node:crypto";
import { getCurrentBrand } from "@/lib/brand";

// Mismos 5 permisos reales confirmados a mano con un post real publicado
// (docs/PROGRESS.md 2026-12-29) — nunca se le pide al usuario un token,
// el intercambio code->token pasa server-to-server en el callback.
const SCOPES = "business_management,instagram_basic,instagram_content_publish,pages_read_engagement,pages_show_list";

export async function GET(request: NextRequest) {
  const brand = await getCurrentBrand();
  if (!brand) return NextResponse.redirect(new URL("/login", request.url));

  const state = randomBytes(16).toString("hex");
  const redirectUri = new URL("/api/meta/callback", request.url).toString();
  const authUrl = new URL("https://www.facebook.com/v27.0/dialog/oauth");
  authUrl.searchParams.set("client_id", process.env.META_APP_ID!);
  authUrl.searchParams.set("redirect_uri", redirectUri);
  authUrl.searchParams.set("scope", SCOPES);
  authUrl.searchParams.set("response_type", "code");
  authUrl.searchParams.set("state", state);

  const response = NextResponse.redirect(authUrl);
  response.cookies.set("meta_oauth_state", state, { httpOnly: true, maxAge: 600, path: "/", sameSite: "lax" });
  return response;
}
