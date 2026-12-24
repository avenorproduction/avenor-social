// Smoke test real del Creative Director + motor de diseño: llamada real a
// Anthropic para las decisiones de contenido, render real con
// satori+resvg-js+sharp, subida real al bucket de Storage (RLS, token del
// usuario real), y verificación de que content_versions/content_assets
// quedan bien en la base. Mismo patrón que test-copywriter.mjs/test-qc.mjs:
// no pasa por Next.js, pero reproduce exactamente la lógica de
// src/lib/agents/creative-director.ts + src/lib/design/*.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import Anthropic from "@anthropic-ai/sdk";
import satori from "satori";
import { Resvg } from "@resvg/resvg-js";
import sharp from "sharp";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, "..");

function loadEnvLocal() {
  const txt = fs.readFileSync(path.join(root, ".env.local"), "utf8");
  const env = {};
  for (const line of txt.split("\n")) {
    const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (m) env[m[1]] = m[2];
  }
  return env;
}
const env = loadEnvLocal();
const anthropic = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY });
const MODEL = "claude-sonnet-5-5"; // mismo modelo que rules.ts asigna a "creative-director.brief"

// --- mismo WCAG contrast picker que src/lib/design/contrast.ts ---
function hexToRgb(hex) {
  const m = hex.replace("#", "");
  return [parseInt(m.slice(0, 2), 16), parseInt(m.slice(2, 4), 16), parseInt(m.slice(4, 6), 16)];
}
function relativeLuminance([r, g, b]) {
  const [rs, gs, bs] = [r, g, b].map((c) => {
    const v = c / 255;
    return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * rs + 0.7152 * gs + 0.0722 * bs;
}
function contrastRatio(hexA, hexB) {
  const lA = relativeLuminance(hexToRgb(hexA));
  const lB = relativeLuminance(hexToRgb(hexB));
  const [lighter, darker] = lA > lB ? [lA, lB] : [lB, lA];
  return (lighter + 0.05) / (darker + 0.05);
}
function pickReadableTextColor(bgs) {
  const w = bgs.reduce((s, bg) => s + contrastRatio("#ffffff", bg), 0) / bgs.length;
  const d = bgs.reduce((s, bg) => s + contrastRatio("#0a0a0b", bg), 0) / bgs.length;
  if (w >= 3 && w >= d) return "#ffffff";
  if (d >= 3) return "#0a0a0b";
  return w >= d ? "#ffffff" : "#0a0a0b";
}

async function main() {
  const ts = Date.now();
  const email = `creative-director-test-${ts}@avenor.test`;
  const signupRes = await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/auth/v1/signup`, {
    method: "POST",
    headers: { apikey: env.NEXT_PUBLIC_SUPABASE_ANON_KEY, "Content-Type": "application/json" },
    body: JSON.stringify({ email, password: "testpass123", data: { company_name: "Capisto Creative Test" } }),
  }).then((r) => r.json());
  const userId = signupRes.id ?? signupRes.user?.id;
  console.log("user:", userId);

  const orgRes = await fetch(
    `${env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/memberships?user_id=eq.${userId}&select=organization_id`,
    { headers: { apikey: env.SUPABASE_SERVICE_ROLE_KEY, Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}` } },
  ).then((r) => r.json());
  const orgId = orgRes[0].organization_id;
  const brandRes = await fetch(
    `${env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/brands?organization_id=eq.${orgId}&select=id`,
    { headers: { apikey: env.SUPABASE_SERVICE_ROLE_KEY, Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}` } },
  ).then((r) => r.json());
  const brandId = brandRes[0].id;
  console.log("brand:", brandId);

  const tokenRes = await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: { apikey: env.NEXT_PUBLIC_SUPABASE_ANON_KEY, "Content-Type": "application/json" },
    body: JSON.stringify({ email, password: "testpass123" }),
  }).then((r) => r.json());
  const userToken = tokenRes.access_token;
  const userHeaders = { apikey: env.NEXT_PUBLIC_SUPABASE_ANON_KEY, Authorization: `Bearer ${userToken}`, "Content-Type": "application/json" };

  // sin colores de marca configurados a propósito -> debe caer al gradiente default de Avenor (meta.usesDefaultPalette)
  const copy = {
    title: "Nuevo depto en Palermo",
    caption: "2 ambientes luminosos a 3 cuadras del subte, con balcón al frente. Ideal para quien busca cercanía y buena luz todo el día.",
    hashtags: ["#palermo", "#inmobiliaria"],
    cta: "Agendá tu visita",
    variants: [],
  };

  const contentItemRes = await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/content_items`, {
    method: "POST",
    headers: { ...userHeaders, Prefer: "return=representation" },
    body: JSON.stringify({ brand_id: brandId, kind: "post", status: "pending_approval" }),
  }).then((r) => r.json());
  const contentItemId = contentItemRes[0]?.id;
  console.log("content_item (RLS):", contentItemId);

  const versionRes = await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/content_versions`, {
    method: "POST",
    headers: { ...userHeaders, Prefer: "return=representation" },
    body: JSON.stringify({ content_item_id: contentItemId, version_number: 1, copy }),
  }).then((r) => r.json());
  const versionId = versionRes[0]?.id;
  console.log("content_version (RLS):", versionId);

  // 1) Creative Director real (Anthropic)
  const system = `Sos el Creative Director de Avenor Social. Te paso el copy completo de un post y tenés que decidir qué texto corto va DENTRO de la imagen (1080x1080) — el caption completo nunca entra en una imagen, así que tu trabajo es condensar, no repetir todo.

Reglas:
- "headline": la idea central del post en una frase corta y potente, máximo ~90 caracteres, pensada para leerse en un segundo. Nunca inventes datos que no estén en el copy que te paso.
- "highlight": un tag/badge opcional de 1 a 3 palabras (ej: "NUEVO", "ÚLTIMAS UNIDADES", "OFERTA") solo si el copy realmente sugiere una urgencia o novedad real — si no hay base para eso, usá null, no inventes urgencia.
- Respondé ÚNICAMENTE con JSON: {"headline": string, "highlight": string | null}`;
  const userMessage = `Título: ${copy.title}\nCaption completo: ${copy.caption}\nCTA: ${copy.cta}`;

  const response = await anthropic.messages.create({ model: MODEL, system, max_tokens: 300, messages: [{ role: "user", content: userMessage }] });
  const text = response.content.filter((b) => b.type === "text").map((b) => b.text).join("\n");
  const cd = JSON.parse(text.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, ""));
  console.log("\n--- Creative Director (real, Anthropic) ---");
  console.log(JSON.stringify(cd, null, 2));
  if (!cd.headline || typeof cd.headline !== "string") {
    console.error("FAIL: el Creative Director no devolvió un headline válido");
    process.exit(1);
  }

  // 2) armar el AvenorDesignDocument (misma lógica que buildAnnouncementDocument, sin colores de marca -> default)
  const colorA = "#ec4899";
  const colorB = "#7c3aed";
  const textColor = pickReadableTextColor([colorA, colorB]);
  console.log(`\nusesDefaultPalette: true, textColor elegido por contraste real: ${textColor}`);

  const width = 1080;
  const height = 1080;
  const headline = cd.headline.length > 90 ? cd.headline.slice(0, 90) + "…" : cd.headline;

  // 3) render real: satori -> svg -> resvg -> png -> sharp -> jpeg
  const fontsDir = path.join(root, "src/lib/design/fonts");
  const fonts = [
    { name: "Inter", data: fs.readFileSync(path.join(fontsDir, "Inter-Regular.ttf")), weight: 400, style: "normal" },
    { name: "Inter", data: fs.readFileSync(path.join(fontsDir, "Inter-Bold.ttf")), weight: 700, style: "normal" },
  ];

  const tree = {
    type: "div",
    props: {
      style: { width, height, display: "flex", position: "relative", backgroundImage: `linear-gradient(135deg, ${colorA} 0%, ${colorB} 100%)` },
      children: [
        {
          type: "div",
          props: {
            style: { position: "absolute", left: 72, top: 280, width: 936, height: 560, display: "flex", alignItems: "center", fontFamily: "Inter", fontSize: 72, fontWeight: 700, color: textColor, lineHeight: 1.15 },
            children: headline,
          },
        },
      ],
    },
  };

  const t0 = Date.now();
  const svg = await satori(tree, { width, height, fonts });
  const resvg = new Resvg(svg, { fitTo: { mode: "width", value: width } });
  const png = resvg.render().asPng();
  const jpeg = await sharp(png).jpeg({ quality: 90 }).toBuffer();
  console.log(`render real (${Date.now() - t0}ms): ${jpeg.length} bytes JPEG`);
  if (jpeg.length < 1000) {
    console.error("FAIL: el JPEG renderizado es sospechosamente chico, probablemente vacío/corrupto");
    process.exit(1);
  }

  // 4) subida real a Storage (RLS, como el usuario real) vía la API REST de Storage
  const storagePath = `${brandId}/${versionId}.jpg`;
  const uploadRes = await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/content-assets/${storagePath}`, {
    method: "POST",
    headers: { apikey: env.NEXT_PUBLIC_SUPABASE_ANON_KEY, Authorization: `Bearer ${userToken}`, "Content-Type": "image/jpeg" },
    body: jpeg,
  });
  console.log("\nupload a content-assets (RLS):", uploadRes.status, uploadRes.ok ? "OK" : await uploadRes.text());
  if (!uploadRes.ok) {
    console.error("FAIL: la subida a Storage no debería fallar con las policies de la migración 20261223000300");
    process.exit(1);
  }

  // 5) persistir design_document + content_assets, como el Server Action
  const designDocument = {
    id: versionId,
    version: 1,
    format: "1080x1080",
    background: { kind: "gradient", angleDeg: 135, stops: [{ color: colorA, offset: 0 }, { color: colorB, offset: 1 }] },
    layers: [{ kind: "text", content: headline, typography: { fontFamily: "Inter", fontSize: 72, fontWeight: 700, color: textColor, lineHeight: 1.15 }, position: { x: 72, y: 280, w: 936, h: 560 }, align: "left" }],
    safeZones: [],
    meta: { usesDefaultPalette: true, truncated: cd.headline.length > 90 },
  };
  const updateVersionRes = await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/content_versions?id=eq.${versionId}`, {
    method: "PATCH",
    headers: userHeaders,
    body: JSON.stringify({ design_document: designDocument }),
  });
  console.log("update content_versions.design_document (RLS):", updateVersionRes.status);

  const assetRes = await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/content_assets`, {
    method: "POST",
    headers: userHeaders,
    body: JSON.stringify({ content_version_id: versionId, kind: "image", storage_key: storagePath, width, height }),
  });
  console.log("insert content_assets (RLS):", assetRes.status, assetRes.ok ? "OK" : await assetRes.text());
  if (!assetRes.ok) {
    console.error("FAIL: insert de content_assets no debería fallar (RLS vía join a content_versions->content_items->user_can_access_brand)");
    process.exit(1);
  }

  // 6) confirmar leyendo de vuelta (select real, no asumir que el insert implica que el select también anda)
  const check = await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/content_versions?id=eq.${versionId}&select=design_document,content_assets(storage_key,width,height)`, { headers: userHeaders }).then((r) => r.json());
  console.log("\nverificación final (RLS select):", JSON.stringify(check[0], null, 2).slice(0, 300));
  if (!check[0]?.design_document || !check[0]?.content_assets?.length) {
    console.error("FAIL: design_document o content_assets no se pueden leer de vuelta");
    process.exit(1);
  }

  console.log("\n--- cleanup ---");
  const delOrg = await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/organizations?id=eq.${orgId}`, {
    method: "DELETE",
    headers: { apikey: env.SUPABASE_SERVICE_ROLE_KEY, Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}` },
  });
  console.log("delete org:", delOrg.status);
  const delUser = await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/auth/v1/admin/users/${userId}`, {
    method: "DELETE",
    headers: { apikey: env.SUPABASE_SERVICE_ROLE_KEY, Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}` },
  });
  console.log("delete user:", delUser.status);
  const delObj = await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/content-assets/${storagePath}`, {
    method: "DELETE",
    headers: { apikey: env.SUPABASE_SERVICE_ROLE_KEY, Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}` },
  });
  console.log("delete storage object:", delObj.status);

  console.log("\nTodos los chequeos de Creative Director + motor de diseño pasaron.");
}

main().catch((e) => {
  console.error("FAILED:", e);
  process.exit(1);
});
