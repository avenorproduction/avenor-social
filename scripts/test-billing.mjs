// Smoke test real de Settings/Billing (Fase 4 ítem 1): browser real contra
// el dev server real — misma razón que los demás tests de UI con Server
// Actions (getBillingOverview/changePlan viven en src/app/(app)/settings/actions.ts).
import { chromium } from "playwright";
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
const svc = { apikey: env.SUPABASE_SERVICE_ROLE_KEY, Authorization: "Bearer " + env.SUPABASE_SERVICE_ROLE_KEY, "Content-Type": "application/json" };
const BASE_URL = "http://localhost:3000";
const ts = Date.now();
const email = `billing-ui-test-${ts}@avenor.test`;
const password = "testpass123";

async function main() {
  let failures = 0;
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });

  await page.goto(`${BASE_URL}/signup`);
  await page.fill('input[placeholder="Nombre de tu empresa"]', "Capisto Billing UI Test");
  await page.fill('input[type="email"]', email);
  await page.fill('input[type="password"]', password);
  await page.click('button[type="submit"]');
  await page.waitForURL(/\/(onboarding|dashboard)/, { timeout: 20000 });

  await page.goto(`${BASE_URL}/settings`);
  await page.waitForLoadState("networkidle");
  const bodyText1 = await page.textContent("body");
  console.log("muestra plan Essential:", bodyText1.includes("Essential"));
  console.log("muestra saldo $20:", bodyText1.includes("20.0000"));
  if (!bodyText1.includes("Essential")) {
    console.error("FAIL: el plan trial (Essential) no se ve en /settings");
    failures++;
  }
  if (!bodyText1.includes("20.0000")) {
    console.error("FAIL: el saldo de crédito inicial ($20) no se ve en /settings");
    failures++;
  }

  // --- cambiar a plan Business vía la UI real ---
  await page.click('button:has-text("Elegir Business")');
  await page.waitForTimeout(1500);
  await page.reload();
  await page.waitForLoadState("networkidle");
  const bodyText2 = await page.textContent("body");
  console.log("tras cambiar, muestra 'Plan actual' en Business:", bodyText2.includes("Business — $149"));
  if (!bodyText2.includes("Business — $149")) {
    console.error("FAIL: el cambio de plan a Business no se reflejó en /settings");
    failures++;
  }

  // --- verificar en la base real ---
  const userRes = await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/auth/v1/admin/users?email=${encodeURIComponent(email)}`, { headers: svc }).then((r) => r.json());
  const userId = userRes.users?.[0]?.id;
  const memberships = await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/memberships?user_id=eq.${userId}&select=organization_id`, { headers: svc }).then((r) => r.json());
  const orgId = memberships[0].organization_id;
  const org = await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/organizations?id=eq.${orgId}&select=*,plans(key)`, { headers: svc }).then((r) => r.json());
  const subs = await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/subscriptions?organization_id=eq.${orgId}&select=*,plans(key)`, { headers: svc }).then((r) => r.json());
  console.log("organizations.plan real:", org[0]?.plans?.key, "| subscriptions.plan real:", subs[0]?.plans?.key);
  if (org[0]?.plans?.key !== "business" || subs[0]?.plans?.key !== "business") {
    console.error("FAIL: organizations.plan_id/subscriptions.plan_id no quedaron en 'business' en la base real");
    failures++;
  }

  await browser.close();
  for (const m of memberships) {
    await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/organizations?id=eq.${m.organization_id}`, { method: "DELETE", headers: svc });
  }
  if (userId) await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/auth/v1/admin/users/${userId}`, { method: "DELETE", headers: svc });
  console.log("cleanup: org y usuario de prueba eliminados");

  if (failures > 0) {
    console.error(`\n${failures} chequeo(s) fallaron`);
    process.exit(1);
  }
  console.log("\nTodos los chequeos de Billing (Settings) pasaron.");
}

main().catch((e) => {
  console.error("FAILED:", e);
  process.exit(1);
});
