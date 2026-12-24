// Smoke test real del Catálogo (Fase 2 ítem 4): crea un brand_item real
// (RLS, usuario real), verifica que se puede leer de vuelta, y reproduce la
// lógica real de generatePost() cuando viene con brandItemId: los datos del
// ítem tienen que llegar íntegros al Copywriter como itemFacts y
// content_items.brand_item_id tiene que quedar seteado — sin eso, Fase 2
// ítem 4 ("a partir de un brand_item real cargado por el usuario") no está
// resuelto de verdad, por más que el formulario libre funcione.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import Anthropic from "@anthropic-ai/sdk";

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
const MODEL = "claude-sonnet-5-5";

async function main() {
  const ts = Date.now();
  const email = `catalog-test-${ts}@avenor.test`;
  const signupRes = await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/auth/v1/signup`, {
    method: "POST",
    headers: { apikey: env.NEXT_PUBLIC_SUPABASE_ANON_KEY, "Content-Type": "application/json" },
    body: JSON.stringify({ email, password: "testpass123", data: { company_name: "Capisto Catalog Test" } }),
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

  let failures = 0;

  // 1) crear un brand_item real (RLS) — igual que createBrandItem()
  const attributes = { description: "2 ambientes luminosos a 3 cuadras del subte, con balcón al frente", price: "USD 145.000", location: "Palermo, CABA" };
  const itemRes = await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/brand_items`, {
    method: "POST",
    headers: { ...userHeaders, Prefer: "return=representation" },
    body: JSON.stringify({ brand_id: brandId, item_type: "property", title: "Depto 2 ambientes en Palermo", attributes, status: "active" }),
  }).then((r) => r.json());
  const brandItemId = itemRes[0]?.id;
  console.log("brand_item creado (RLS):", brandItemId);
  if (!brandItemId) {
    console.error("FAIL: no se pudo crear el brand_item con RLS del usuario real");
    process.exit(1);
  }

  // 2) leerlo de vuelta — igual que listBrandItems()
  const listRes = await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/brand_items?brand_id=eq.${brandId}&select=id,item_type,title,attributes,status`, { headers: userHeaders }).then((r) => r.json());
  console.log("listBrandItems (RLS):", JSON.stringify(listRes));
  if (listRes.length !== 1 || listRes[0].attributes.price !== attributes.price) {
    console.error("FAIL: el ítem leído de vuelta no matchea lo que se insertó");
    failures++;
  }

  // 3) reproducir generatePost(objective, brief, brandItemId): fetch del ítem + armado de itemFacts, igual que content/actions.ts
  const fetchedItem = await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/brand_items?id=eq.${brandItemId}&brand_id=eq.${brandId}&select=id,title,item_type,attributes,status`, { headers: userHeaders }).then((r) => r.json());
  const brandItem = fetchedItem[0];
  const itemFacts = { title: brandItem.title, itemType: brandItem.item_type, status: brandItem.status, ...brandItem.attributes };
  console.log("\nitemFacts armados:", JSON.stringify(itemFacts));

  // 4) content_item con brand_item_id seteado — igual que el insert de generatePost()
  const contentItemRes = await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/content_items`, {
    method: "POST",
    headers: { ...userHeaders, Prefer: "return=representation" },
    body: JSON.stringify({ brand_id: brandId, kind: "post", status: "draft", brand_item_id: brandItemId }),
  }).then((r) => r.json());
  const contentItemId = contentItemRes[0]?.id;
  console.log("content_item con brand_item_id (RLS):", contentItemId, "brand_item_id:", contentItemRes[0]?.brand_item_id);
  if (contentItemRes[0]?.brand_item_id !== brandItemId) {
    console.error("FAIL: content_items.brand_item_id no quedó seteado al ítem real");
    failures++;
  }

  // 5) Copywriter real (Anthropic) con itemFacts — verificar que no inventa un dato fuera de itemFacts (ej: una ubicación distinta)
  const system = `Sos el Copywriter de Avenor Social — generás copy para redes sociales de una marca real.

Reglas que no podés romper:
- Nunca inventes precios, características o disponibilidad que no te den explícitamente en "Datos reales del ítem". Si falta un dato, no lo menciones, no lo inventes.
- Respetá el tono de marca indicado.
- Nunca uses ninguna de las palabras prohibidas de la marca.
- Respondé ÚNICAMENTE con un objeto JSON válido, sin texto antes ni después, con esta forma exacta:
{"title": string, "caption": string, "hashtags": string[], "cta": string, "variants": [{"caption": string}]}`;
  const userMessage = [
    "Tono de marca: profesional y cercano",
    "Tipo de contenido: post",
    "Objetivo: anunciar la propiedad",
    "Brief: contá los datos reales del depto",
    `Datos reales del ítem (no inventar nada fuera de esto): ${JSON.stringify(itemFacts)}`,
  ].join("\n");

  const response = await anthropic.messages.create({ model: MODEL, system, max_tokens: 1024, messages: [{ role: "user", content: userMessage }] });
  const text = response.content.filter((b) => b.type === "text").map((b) => b.text).join("\n");
  const copy = JSON.parse(text.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, ""));
  console.log("\nCopywriter real con itemFacts del catálogo:", JSON.stringify(copy, null, 2));

  const fullText = `${copy.title} ${copy.caption}`.toLowerCase();
  if (!fullText.includes("palermo")) {
    console.error('FAIL: el copy no menciona "Palermo" (el dato real de ubicación que sí estaba en itemFacts) — señal de que itemFacts no se está usando');
    failures++;
  }
  // No se puede assertar negativamente "no inventó nada" con un string-match genérico
  // (cualquier palabra del copy podría ser una coincidencia casual) — esa
  // invariante de no-alucinación ya la cubre test-qc.mjs sobre copy real
  // publicable; acá lo que importa es que itemFacts llegó y se usó.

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

  if (failures > 0) {
    console.error(`\n${failures} chequeo(s) fallaron`);
    process.exit(1);
  }
  console.log("\nTodos los chequeos del catálogo pasaron.");
}

main().catch((e) => {
  console.error("FAILED:", e);
  process.exit(1);
});
