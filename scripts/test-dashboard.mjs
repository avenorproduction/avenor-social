// Smoke test real de Dashboard + Activity Center: reproduce las queries de
// src/app/(app)/dashboard/page.tsx y src/lib/activity.ts contra la base
// real, con datos reales creados en la misma corrida (no mocks) — para
// confirmar que los conteos y el costo mensual realmente reflejan lo que
// hay en la base, con el token del usuario (RLS).
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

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

async function main() {
  const ts = Date.now();
  const email = `dashboard-test-${ts}@avenor.test`;
  const signupRes = await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/auth/v1/signup`, {
    method: "POST",
    headers: { apikey: env.NEXT_PUBLIC_SUPABASE_ANON_KEY, "Content-Type": "application/json" },
    body: JSON.stringify({ email, password: "testpass123", data: { company_name: "Capisto Dashboard Test" } }),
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

  // dato conocido: 2 content_items (1 pending_approval, 1 draft), 1 agent_run succeeded, 1 cost_event de $0.1234
  await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/content_items`, {
    method: "POST",
    headers: userHeaders,
    body: JSON.stringify([
      { brand_id: brandId, kind: "post", status: "pending_approval" },
      { brand_id: brandId, kind: "post", status: "draft" },
    ]),
  });

  const agentRunRes = await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/agent_runs`, {
    method: "POST",
    headers: { ...userHeaders, Prefer: "return=representation" },
    body: JSON.stringify({ brand_id: brandId, agent_key: "copywriter", status: "succeeded", cost_usd: 0.1234, model_used: "claude-sonnet-5-5", started_at: new Date().toISOString(), finished_at: new Date().toISOString(), output: { title: "Post de prueba" } }),
  }).then((r) => r.json());
  const agentRunId = agentRunRes[0]?.id;

  const KNOWN_COST = 0.1234;
  await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/cost_events`, {
    method: "POST",
    headers: userHeaders,
    body: JSON.stringify({ organization_id: orgId, brand_id: brandId, agent_run_id: agentRunId, provider: "anthropic", model: "claude-sonnet-5-5", units: 1000, unit_type: "token_in", cost_usd: KNOWN_COST }),
  });

  let failures = 0;

  // --- misma query que dashboard/page.tsx ---
  const contentItemsRes = await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/content_items?brand_id=eq.${brandId}&select=status`, { headers: userHeaders }).then((r) => r.json());
  const statusCounts = contentItemsRes.reduce((acc, item) => { acc[item.status] = (acc[item.status] ?? 0) + 1; return acc; }, {});
  console.log("\nstatusCounts:", JSON.stringify(statusCounts));
  if (statusCounts["pending_approval"] !== 1 || statusCounts["draft"] !== 1) {
    console.error("FAIL: los conteos por estado no reflejan los 2 content_items creados");
    failures++;
  }

  const startOfMonth = new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString();
  const costRes = await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/cost_events?brand_id=eq.${brandId}&select=cost_usd&created_at=gte.${startOfMonth}`, { headers: userHeaders }).then((r) => r.json());
  const monthlyCost = costRes.reduce((sum, row) => sum + Number(row.cost_usd), 0);
  console.log("monthlyCost:", monthlyCost);
  if (Math.abs(monthlyCost - KNOWN_COST) > 0.0001) {
    console.error(`FAIL: el costo mensual (${monthlyCost}) no matchea el cost_event conocido (${KNOWN_COST})`);
    failures++;
  }

  // --- misma query que getRecentAgentRuns ---
  const runsRes = await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/agent_runs?brand_id=eq.${brandId}&select=id,agent_key,status,cost_usd,model_used,started_at,finished_at,output&order=started_at.desc.nullslast&limit=5`, { headers: userHeaders }).then((r) => r.json());
  console.log("agent_runs recientes:", JSON.stringify(runsRes.map((r) => ({ agent_key: r.agent_key, status: r.status, cost_usd: r.cost_usd }))));
  if (runsRes.length !== 1 || runsRes[0].agent_key !== "copywriter" || Number(runsRes[0].cost_usd) !== KNOWN_COST) {
    console.error("FAIL: getRecentAgentRuns no devuelve el agent_run real creado");
    failures++;
  }
  if (runsRes[0]?.output?.title !== "Post de prueba") {
    console.error("FAIL: el output del agent_run (lo que summarizeOutput() usa en Activity Center) no se puede leer de vuelta");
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
  console.log("\nTodos los chequeos de Dashboard/Activity Center pasaron.");
}

main().catch((e) => {
  console.error("FAILED:", e);
  process.exit(1);
});
