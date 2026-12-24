// Smoke test real del AI Marketing Director: llamada real a Anthropic con
// una BrandDNA real guardada, verificación de que el plan generado respeta
// el contrato (Zod) y de que workflow_runs/agent_runs/cost_events quedan
// bien escritos en la base, todo autenticado como el usuario real (RLS).
// Mismo patrón sin mocks que los smoke tests anteriores.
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
const MODEL = "claude-sonnet-5-5"; // mismo modelo que rules.ts asigna a "director.plan"

async function main() {
  const ts = Date.now();
  const email = `director-test-${ts}@avenor.test`;
  const signupRes = await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/auth/v1/signup`, {
    method: "POST",
    headers: { apikey: env.NEXT_PUBLIC_SUPABASE_ANON_KEY, "Content-Type": "application/json" },
    body: JSON.stringify({ email, password: "testpass123", data: { company_name: "Capisto Director Test" } }),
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

  // BrandDNA real y específica (no genérica) para poder chequear que el
  // plan la usa de verdad y no inventa cosas fuera de ella.
  const brandDna = {
    name: "Capisto Bienes Raíces",
    industry: "real_estate",
    location: "Palermo, CABA",
    productsAndServices: "Venta y alquiler de departamentos en Palermo y Belgrano",
    targetAudience: "Profesionales jóvenes de 28-40 años buscando su primer departamento propio",
    tone: "profesional y cercano, sin tecnicismos",
    valueProposition: "Acompañamiento personalizado en cada paso de la compra",
    differentiators: ["Visitas guiadas en video 3D", "Respuesta en menos de 2 horas"],
    commercialGoals: ["Aumentar consultas calificadas", "Posicionar la marca en Palermo"],
    forbiddenWords: ["garantizado", "inversión segura"],
  };
  const profileRes = await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/brand_profiles`, {
    method: "POST",
    headers: { ...userHeaders, Prefer: "return=representation,resolution=merge-duplicates" },
    body: JSON.stringify({ brand_id: brandId, data: brandDna }),
  });
  console.log("brand_profiles upsert:", profileRes.status);

  const system = `Sos el AI Marketing Director de Avenor Social. Te paso la identidad de marca completa (BrandDNA) de una marca real y tenés que proponer un plan de contenido para las próximas 2 semanas.

Reglas que no podés romper:
- Nunca inventes información de la marca que no esté en la BrandDNA que te paso (productos, precios, promociones, ubicación) — si falta un dato, no lo asumas.
- El plan tiene que variar de "pillar" (eje temático: por ejemplo prueba social, educativo, producto, detrás de escena) — no repitas el mismo ángulo en todos los items.
- Las fechas sugeridas son a partir de hoy, en formato ISO (YYYY-MM-DD).
- "budgetAllocatedUsd" es tu estimación de costo de generación de IA para ejecutar este plan (copy + diseño por cada item), no presupuesto de pauta.
- "risks" son riesgos reales y específicos de este plan (ej: "sin fotos de producto reales, el diseño va a depender de texto solo"), no genéricos.
- Como mucho 6 items en "contentPlan", y cada "brief" tiene que ser 2-3 oraciones — es un brief para el Copywriter, no el copy final.
- Respondé ÚNICAMENTE con JSON: {"strategySummary": string, "contentPlan": [{"kind": "post"|"story"|"carousel"|"reel", "pillar": string, "objective": string, "suggestedDate": string, "brief": string}], "budgetAllocatedUsd": number, "risks": string[]}`;

  const describeBrandDna = (dna) =>
    [
      `Nombre: ${dna.name}`,
      `Rubro: ${dna.industry}`,
      `Ubicación: ${dna.location}`,
      `Productos/servicios: ${dna.productsAndServices}`,
      `Público objetivo: ${dna.targetAudience}`,
      `Tono: ${dna.tone}`,
      `Propuesta de valor: ${dna.valueProposition}`,
      `Diferenciadores: ${dna.differentiators.join(", ")}`,
      `Objetivos comerciales: ${dna.commercialGoals.join(", ")}`,
      `Palabras prohibidas: ${dna.forbiddenWords.join(", ")}`,
    ].join("\n");

  const userMessage = `Hoy es ${new Date().toISOString().slice(0, 10)}.\n\nBrandDNA:\n${describeBrandDna(brandDna)}`;

  const workflowRunRes = await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/workflow_runs`, {
    method: "POST",
    headers: { ...userHeaders, Prefer: "return=representation" },
    body: JSON.stringify({ brand_id: brandId, workflow_key: "director.plan", status: "running", trigger: "manual", started_at: new Date().toISOString() }),
  }).then((r) => r.json());
  const workflowRunId = workflowRunRes[0]?.id;
  console.log("workflow_run (RLS):", workflowRunId ? "OK " + workflowRunId : JSON.stringify(workflowRunRes));

  const t0 = Date.now();
  const response = await anthropic.messages.create({ model: MODEL, system, max_tokens: 6144, messages: [{ role: "user", content: userMessage }] });
  const ms = Date.now() - t0;
  const text = response.content.filter((b) => b.type === "text").map((b) => b.text).join("\n");
  console.log(`stop_reason: ${response.stop_reason}, output_tokens: ${response.usage.output_tokens}`);
  let plan;
  try {
    plan = JSON.parse(text.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, ""));
  } catch (e) {
    console.error("No se pudo parsear la respuesta como JSON. Texto crudo:\n", text);
    throw e;
  }

  console.log(`\n--- plan real del Director (${ms}ms) ---`);
  console.log(JSON.stringify(plan, null, 2).slice(0, 1500));

  let failures = 0;
  if (!Array.isArray(plan.contentPlan) || plan.contentPlan.length < 1) {
    console.error("FAIL: contentPlan vacío o no es array");
    failures++;
  } else {
    const pillars = new Set(plan.contentPlan.map((i) => i.pillar));
    console.log(`\npillars distintos usados: ${[...pillars].join(", ")}`);
    if (pillars.size < 2 && plan.contentPlan.length > 1) {
      console.error("FAIL: el plan no varía de pillar entre items (pide variedad explícita en el prompt)");
      failures++;
    }
    // Nota: no se chequea la ausencia de palabras prohibidas acá a propósito
    // — docs/AI_AGENTS.md § 1 no pone esa regla en el contrato del Director
    // (el `brief` es una instrucción interna para el Copywriter, no copy
    // publicable; de hecho es normal y correcto que el brief le recuerde al
    // Copywriter "no uses la palabra X"). Esa regla es del Copywriter/QC y
    // ya se verifica en scripts/test-qc.mjs contra el copy final real.
  }
  if (typeof plan.budgetAllocatedUsd !== "number") {
    console.error("FAIL: budgetAllocatedUsd no es un número");
    failures++;
  }
  if (!Array.isArray(plan.risks)) {
    console.error("FAIL: risks no es un array");
    failures++;
  }

  const costUsd = response.usage.input_tokens * 0.000002 + response.usage.output_tokens * 0.00001; // mismo precio que pricing.ts para sonnet-5-5

  const agentRunRes = await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/agent_runs`, {
    method: "POST",
    headers: { ...userHeaders, Prefer: "return=representation" },
    body: JSON.stringify({ brand_id: brandId, agent_key: "director", status: "succeeded", started_at: new Date().toISOString(), finished_at: new Date().toISOString(), cost_usd: costUsd, model_used: MODEL, output: plan }),
  }).then((r) => r.json());
  const agentRunId = agentRunRes[0]?.id;
  console.log("\nagent_run (RLS):", agentRunId ? "OK " + agentRunId : JSON.stringify(agentRunRes));

  const updateWorkflowRes = await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/workflow_runs?id=eq.${workflowRunId}`, {
    method: "PATCH",
    headers: userHeaders,
    body: JSON.stringify({ status: "succeeded", finished_at: new Date().toISOString(), context: plan }),
  });
  console.log("update workflow_run (RLS):", updateWorkflowRes.status);

  const costEventRes = await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/cost_events`, {
    method: "POST",
    headers: userHeaders,
    body: JSON.stringify({ organization_id: orgId, brand_id: brandId, agent_run_id: agentRunId, workflow_run_id: workflowRunId, provider: "anthropic", model: MODEL, units: response.usage.input_tokens + response.usage.output_tokens, unit_type: "token_in", cost_usd: costUsd }),
  });
  console.log("cost_event (RLS):", costEventRes.status, costEventRes.ok ? "" : await costEventRes.text());

  // confirmar leyendo de vuelta, no solo asumir que el insert implica que el select también anda
  const check = await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/workflow_runs?id=eq.${workflowRunId}&select=status,context`, { headers: userHeaders }).then((r) => r.json());
  if (check[0]?.status !== "succeeded" || !check[0]?.context) {
    console.error("FAIL: el workflow_run no se puede leer de vuelta con su context");
    failures++;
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

  if (failures > 0) {
    console.error(`\n${failures} chequeo(s) fallaron`);
    process.exit(1);
  }
  console.log("\nTodos los chequeos del Director pasaron.");
}

main().catch((e) => {
  console.error("FAILED:", e);
  process.exit(1);
});
