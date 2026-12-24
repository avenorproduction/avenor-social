// Smoke test real del Copywriter: pega directo contra Anthropic + Postgres
// real (sin pasar por Next.js, para no necesitar un browser). Crea un
// agent_run / cost_event de verdad, como lo haría la Server Action.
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
const PRICE_IN = 0.000002; // mismo valor que pricing.ts
const PRICE_OUT = 0.00001;

async function main() {
  // 1) usuario + marca de prueba, vía la API REST (mismo patrón que ya usamos)
  const ts = Date.now();
  const email = `copywriter-test-${ts}@avenor.test`;
  const signupRes = await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/auth/v1/signup`, {
    method: "POST",
    headers: { apikey: env.NEXT_PUBLIC_SUPABASE_ANON_KEY, "Content-Type": "application/json" },
    body: JSON.stringify({ email, password: "testpass123", data: { company_name: "Capisto Copywriter Test" } }),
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
  const userHeaders = {
    apikey: env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    Authorization: `Bearer ${userToken}`,
    "Content-Type": "application/json",
  };

  // 1.5) content_item + agent_run "running", igual que hace generatePost() / runCopywriter() — con el token del USUARIO (RLS), no service role
  const contentItemRes = await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/content_items`, {
    method: "POST",
    headers: { ...userHeaders, Prefer: "return=representation" },
    body: JSON.stringify({ brand_id: brandId, kind: "post", status: "draft" }),
  }).then((r) => r.json());
  const contentItemId = contentItemRes[0]?.id;
  console.log("content_item (RLS):", contentItemRes[0] ? "OK " + contentItemId : JSON.stringify(contentItemRes));

  const agentRunRes = await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/agent_runs`, {
    method: "POST",
    headers: { ...userHeaders, Prefer: "return=representation" },
    body: JSON.stringify({ brand_id: brandId, agent_key: "copywriter", status: "running", started_at: new Date().toISOString() }),
  }).then((r) => r.json());
  const agentRunId = agentRunRes[0]?.id;
  console.log("agent_run (RLS):", agentRunRes[0] ? "OK " + agentRunId : JSON.stringify(agentRunRes));

  // 2) llamada REAL a Anthropic (mismo modelo/system prompt que runCopywriter)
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
    "Objetivo: anunciar una propiedad nueva en venta",
    "Brief: depto de 2 ambientes en Palermo, luminoso, a 3 cuadras del subte, balcón al frente",
    'Datos reales del ítem (no inventar nada fuera de esto): {"precio_usd": 95000, "ambientes": 2, "direccion": "Palermo, CABA"}',
  ].join("\n");

  const t0 = Date.now();
  const response = await anthropic.messages.create({
    model: MODEL,
    system,
    max_tokens: 1024,
    messages: [{ role: "user", content: userMessage }],
  });
  const ms = Date.now() - t0;

  const text = response.content.filter((b) => b.type === "text").map((b) => b.text).join("\n");
  const clean = text.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  const parsed = JSON.parse(clean);
  const costUsd = response.usage.input_tokens * PRICE_IN + response.usage.output_tokens * PRICE_OUT;

  console.log(`\n--- respuesta real de Claude (${ms}ms, ${response.usage.input_tokens} in / ${response.usage.output_tokens} out tokens, $${costUsd.toFixed(5)}) ---`);
  console.log(JSON.stringify(parsed, null, 2));

  // 3) cerrar el agent_run + content_version + cost_event, con el token del usuario (RLS)
  const updateRunRes = await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/agent_runs?id=eq.${agentRunId}`, {
    method: "PATCH",
    headers: userHeaders,
    body: JSON.stringify({ status: "succeeded", finished_at: new Date().toISOString(), cost_usd: costUsd, model_used: MODEL, output: parsed }),
  });
  console.log("update agent_run (RLS):", updateRunRes.status);

  const versionRes = await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/content_versions`, {
    method: "POST",
    headers: userHeaders,
    body: JSON.stringify({ content_item_id: contentItemId, version_number: 1, copy: parsed }),
  });
  console.log("content_version (RLS):", versionRes.status);

  const costEventRes = await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/cost_events`, {
    method: "POST",
    headers: userHeaders,
    body: JSON.stringify({
      organization_id: orgId,
      brand_id: brandId,
      agent_run_id: agentRunId,
      provider: "anthropic",
      model: MODEL,
      units: response.usage.input_tokens + response.usage.output_tokens,
      unit_type: "token_in",
      cost_usd: costUsd,
    }),
  });
  console.log("cost_event (RLS):", costEventRes.status, costEventRes.ok ? "" : await costEventRes.text());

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
}

main().catch((e) => {
  console.error("FAILED:", e);
  process.exit(1);
});
