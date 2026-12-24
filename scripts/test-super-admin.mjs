// Smoke test real de Super Admin básico (Fase 2 ítem 8): reproduce
// isSuperAdmin() + las queries cross-tenant de src/app/(app)/super-admin
// contra la base real con service role, y verifica que:
// 1) un email fuera del allowlist de SUPER_ADMIN_EMAILS no pasa el gate;
// 2) el email que sí está en el allowlist pasa;
// 3) los conteos cross-tenant (marcas, costo, contenidos) de una org real
//    recién creada aparecen correctos en el agregado — no es solo "la
//    query no tira error", es "el número es el que tiene que ser".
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

function isSuperAdmin(email) {
  const allowlist = (env.SUPER_ADMIN_EMAILS ?? "").split(",").map((e) => e.trim().toLowerCase()).filter(Boolean);
  return allowlist.includes(email.toLowerCase());
}

async function main() {
  let failures = 0;

  // 1) gate — réplica exacta de isSuperAdmin()
  if (isSuperAdmin("alguien-random@avenor.test")) {
    console.error("FAIL: un email random no debería pasar el gate de Super Admin");
    failures++;
  }
  if (!isSuperAdmin(env.SUPER_ADMIN_EMAILS.split(",")[0].trim())) {
    console.error("FAIL: el email configurado en SUPER_ADMIN_EMAILS debería pasar el gate");
    failures++;
  }
  console.log("gate de isSuperAdmin(): OK (bloquea random, deja pasar el email configurado)");

  // 2) crear una org real con datos conocidos y verificar que el agregado cross-tenant los ve
  const ts = Date.now();
  const email = `super-admin-test-${ts}@avenor.test`;
  const signupRes = await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/auth/v1/signup`, {
    method: "POST",
    headers: { apikey: env.NEXT_PUBLIC_SUPABASE_ANON_KEY, "Content-Type": "application/json" },
    body: JSON.stringify({ email, password: "testpass123", data: { company_name: "Capisto SuperAdmin Test" } }),
  }).then((r) => r.json());
  const userId = signupRes.id ?? signupRes.user?.id;
  const svcHeaders = { apikey: env.SUPABASE_SERVICE_ROLE_KEY, Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`, "Content-Type": "application/json" };

  const orgRes = await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/memberships?user_id=eq.${userId}&select=organization_id`, { headers: svcHeaders }).then((r) => r.json());
  const orgId = orgRes[0].organization_id;
  const brandRes = await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/brands?organization_id=eq.${orgId}&select=id`, { headers: svcHeaders }).then((r) => r.json());
  const brandId = brandRes[0].id;
  console.log("\norg/brand de prueba:", orgId, brandId);

  const agentRunRes = await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/agent_runs`, {
    method: "POST",
    headers: { ...svcHeaders, Prefer: "return=representation" },
    body: JSON.stringify({ brand_id: brandId, agent_key: "copywriter", status: "succeeded", cost_usd: 0.5, started_at: new Date().toISOString() }),
  }).then((r) => r.json());
  const KNOWN_COST = 0.5;
  await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/cost_events`, {
    method: "POST",
    headers: svcHeaders,
    body: JSON.stringify({ organization_id: orgId, brand_id: brandId, agent_run_id: agentRunRes[0].id, provider: "anthropic", model: "claude-sonnet-5-5", units: 100, unit_type: "token_in", cost_usd: KNOWN_COST }),
  });
  await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/content_items`, {
    method: "POST",
    headers: svcHeaders,
    body: JSON.stringify([{ brand_id: brandId, kind: "post", status: "draft" }, { brand_id: brandId, kind: "post", status: "approved" }]),
  });

  // 3) reproducir las queries cross-tenant de super-admin/page.tsx
  const [orgsRes, brandsRes, costRes, itemsRes] = await Promise.all([
    fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/organizations?select=id,name,billing_status,created_at`, { headers: svcHeaders }).then((r) => r.json()),
    fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/brands?select=id,organization_id,name`, { headers: svcHeaders }).then((r) => r.json()),
    fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/cost_events?select=organization_id,cost_usd`, { headers: svcHeaders }).then((r) => r.json()),
    fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/content_items?select=brand_id,status`, { headers: svcHeaders }).then((r) => r.json()),
  ]);

  const thisOrgCost = costRes.filter((r) => r.organization_id === orgId).reduce((s, r) => s + Number(r.cost_usd), 0);
  const thisOrgBrandCount = brandsRes.filter((b) => b.organization_id === orgId).length;
  const thisOrgContentCount = itemsRes.filter((i) => i.brand_id === brandId).length;

  console.log(`org encontrada en el listado cross-tenant: ${orgsRes.some((o) => o.id === orgId)}`);
  console.log(`costo agregado para esta org: $${thisOrgCost} (esperado: $${KNOWN_COST})`);
  console.log(`marcas para esta org: ${thisOrgBrandCount} (esperado: 1)`);
  console.log(`contenidos para esta marca: ${thisOrgContentCount} (esperado: 2)`);

  if (!orgsRes.some((o) => o.id === orgId)) {
    console.error("FAIL: la org de prueba no aparece en el listado cross-tenant de organizations");
    failures++;
  }
  if (Math.abs(thisOrgCost - KNOWN_COST) > 0.0001) {
    console.error("FAIL: el costo agregado no matchea el cost_event real insertado");
    failures++;
  }
  if (thisOrgBrandCount !== 1) {
    console.error("FAIL: el conteo de marcas para esta org no es 1");
    failures++;
  }
  if (thisOrgContentCount !== 2) {
    console.error("FAIL: el conteo de content_items para esta marca no es 2");
    failures++;
  }

  // 4) MRR/ARR real: activar la suscripción de esta org con un plan conocido
  const businessPlan = await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/plans?key=eq.business&select=id,price_usd`, { headers: svcHeaders }).then((r) => r.json());
  await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/subscriptions?organization_id=eq.${orgId}`, {
    method: "PATCH",
    headers: svcHeaders,
    body: JSON.stringify({ status: "active", plan_id: businessPlan[0].id }),
  });
  const subsRes = await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/subscriptions?select=organization_id,status,created_at,plans(price_usd)`, { headers: svcHeaders }).then((r) => r.json());
  const activeSubs = subsRes.filter((s) => s.status === "active");
  const mrr = activeSubs.reduce((sum, s) => sum + Number(s.plans?.price_usd ?? 0), 0);
  const thisOrgIsActive = subsRes.some((s) => s.organization_id === orgId && s.status === "active");
  console.log(`\nsuscripción de esta org activa con plan Business: ${thisOrgIsActive}`);
  console.log(`MRR agregado (incluye esta org, $${businessPlan[0].price_usd}): $${mrr}`);
  if (!thisOrgIsActive) {
    console.error("FAIL: la suscripción de esta org no quedó 'active' tras el update");
    failures++;
  }
  if (mrr < Number(businessPlan[0].price_usd)) {
    console.error("FAIL: el MRR agregado no incluye el precio del plan Business de esta org");
    failures++;
  }

  // 5) churn real: una suscripción creada hace 31 días y cancelada SÍ cuenta como elegible+churned
  const thirtyOneDaysAgo = new Date(Date.now() - 31 * 24 * 60 * 60 * 1000).toISOString();
  await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/subscriptions?organization_id=eq.${orgId}`, {
    method: "PATCH",
    headers: svcHeaders,
    body: JSON.stringify({ status: "canceled", created_at: thirtyOneDaysAgo }),
  });
  const subsAfterCancel = await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/subscriptions?select=organization_id,status,created_at`, { headers: svcHeaders }).then((r) => r.json());
  const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;
  const eligible = subsAfterCancel.filter((s) => Date.now() - new Date(s.created_at).getTime() >= THIRTY_DAYS_MS);
  const churned = eligible.filter((s) => s.status === "canceled");
  const thisOrgEligibleAndChurned = eligible.some((s) => s.organization_id === orgId) && churned.some((s) => s.organization_id === orgId);
  console.log(`churn real: ${churned.length} de ${eligible.length} suscripciones elegibles (30+ días) están canceladas`);
  if (!thisOrgEligibleAndChurned) {
    console.error("FAIL: la suscripción cancelada de 31 días no se contó como elegible+churned");
    failures++;
  }

  console.log("\n--- cleanup ---");
  const delOrg = await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/organizations?id=eq.${orgId}`, { method: "DELETE", headers: svcHeaders });
  console.log("delete org:", delOrg.status);
  const delUser = await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/auth/v1/admin/users/${userId}`, { method: "DELETE", headers: svcHeaders });
  console.log("delete user:", delUser.status);

  if (failures > 0) {
    console.error(`\n${failures} chequeo(s) fallaron`);
    process.exit(1);
  }
  console.log("\nTodos los chequeos de Super Admin pasaron.");
}

main().catch((e) => {
  console.error("FAILED:", e);
  process.exit(1);
});
