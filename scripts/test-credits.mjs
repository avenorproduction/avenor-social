// Smoke test real del sistema de créditos (Fase 4 ítem 1): browser real
// (Playwright) contra el dev server real, mismo motivo que los tests de
// autonomía — el chequeo de presupuesto vive en src/lib/ai-gateway +
// src/lib/billing/credits.ts, invocado desde dentro de los agentes reales,
// así que reimplementarlo a mano no probaría el código real.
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
const email = `credits-test-${ts}@avenor.test`;
const password = "testpass123";

async function main() {
  let failures = 0;
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });

  await page.goto(`${BASE_URL}/signup`);
  await page.fill('input[placeholder="Nombre de tu empresa"]', "Capisto Credits Test");
  await page.fill('input[type="email"]', email);
  await page.fill('input[type="password"]', password);
  await page.click('button[type="submit"]');
  await page.waitForURL(/\/(onboarding|dashboard)/, { timeout: 20000 });
  console.log("signup OK");

  const userRes = await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/auth/v1/admin/users?email=${encodeURIComponent(email)}`, { headers: svc }).then((r) => r.json());
  const userId = userRes.users?.[0]?.id;
  const memberships = await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/memberships?user_id=eq.${userId}&select=organization_id`, { headers: svc }).then((r) => r.json());
  const orgId = memberships[0].organization_id;
  const brands = await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/brands?organization_id=eq.${orgId}&select=id`, { headers: svc }).then((r) => r.json());
  const brandId = brands[0].id;

  // --- caso 1: trial real de $20 al registrarse ---
  const initialBalanceRes = await fetch(
    `${env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/credit_transactions?organization_id=eq.${orgId}&select=*&order=created_at.desc&limit=1`,
    { headers: svc },
  ).then((r) => r.json());
  const initialBalance = Number(initialBalanceRes[0]?.balance_after ?? -1);
  console.log("\nsaldo inicial tras signup:", initialBalance);
  if (initialBalance !== 20) {
    console.error(`FAIL: el saldo inicial debería ser $20 (trial real), vino $${initialBalance}`);
    failures++;
  }

  // --- caso 2: generar un post real descuenta el costo real del ledger ---
  await page.goto(`${BASE_URL}/content`);
  await page.waitForLoadState("networkidle");
  await page.fill('input[placeholder*="Objetivo"]', "Anunciar la marca");
  await page.fill('textarea[placeholder*="Brief"]', "Un post simple de bienvenida, tono profesional y cercano, sin precios ni promesas");
  await page.click('button:has-text("Generar")');
  await page.waitForSelector("text=/QC:|Costo real/", { timeout: 60000 }).catch(() => {});
  await page.waitForTimeout(2000);

  const allTx = await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/credit_transactions?organization_id=eq.${orgId}&select=*&order=created_at.asc`, { headers: svc }).then((r) => r.json());
  console.log("\nTODAS las filas de credit_transactions:", JSON.stringify(allTx, null, 2));
  const costEvents = await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/cost_events?organization_id=eq.${orgId}&select=cost_usd`, { headers: svc }).then((r) => r.json());
  const totalSpent = costEvents.reduce((s, r) => s + Number(r.cost_usd), 0);
  const balanceAfterRes = await fetch(
    `${env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/credit_transactions?organization_id=eq.${orgId}&select=*&order=created_at.desc&limit=1`,
    { headers: svc },
  ).then((r) => r.json());
  const balanceAfter = Number(balanceAfterRes[0]?.balance_after ?? -1);
  console.log(`cost_events reales: ${costEvents.length} filas, total gastado: $${totalSpent.toFixed(4)}`);
  console.log(`saldo tras generar: $${balanceAfter.toFixed(4)} (esperado: $${(initialBalance - totalSpent).toFixed(4)})`);
  if (costEvents.length === 0) {
    console.error("FAIL: no se registró ningún cost_event real para este post (ni Copywriter ni QC cobraron nada)");
    failures++;
  }
  if (Math.abs(balanceAfter - (initialBalance - totalSpent)) > 0.0001) {
    console.error("FAIL: el saldo de créditos no coincide con saldo_inicial - costo_real_total — el ledger se desincronizó");
    failures++;
  }

  // --- caso 3: con saldo en $0, el próximo intento de generar tiene que fallar de verdad, no simular éxito gratis ---
  await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/credit_transactions`, {
    method: "POST",
    headers: svc,
    body: JSON.stringify({ organization_id: orgId, amount: -balanceAfter, reason: "consumption", balance_after: 0 }),
  });
  await page.goto(`${BASE_URL}/content`);
  await page.waitForLoadState("networkidle");
  const contentItemsBefore = await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/content_items?brand_id=eq.${brandId}&select=id`, { headers: svc }).then((r) => r.json());
  await page.fill('input[placeholder*="Objetivo"]', "Otro post cualquiera");
  await page.fill('textarea[placeholder*="Brief"]', "Un segundo post de prueba, cualquier tema");
  await page.click('button:has-text("Generar")');
  await page.waitForTimeout(6000);
  const bodyText = await page.textContent("body");
  const showsBudgetError = /presupuesto|budget/i.test(bodyText);
  console.log("\ncon saldo $0, la UI muestra un error de presupuesto:", showsBudgetError);
  if (!showsBudgetError) {
    console.error("FAIL: con saldo $0 el intento de generar debería fallar con un error de presupuesto visible, no seguir como si nada");
    failures++;
  }
  const contentItemsAfter = await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/content_items?brand_id=eq.${brandId}&select=id,status`, { headers: svc }).then((r) => r.json());
  const newItem = contentItemsAfter.find((i) => !contentItemsBefore.some((b) => b.id === i.id));
  console.log("content_item creado para el intento sin saldo:", newItem ? newItem.status : "(ninguno)");
  if (newItem && newItem.status !== "draft") {
    console.error(`FAIL: el content_item del intento sin saldo no debería haber avanzado más allá de 'draft' (quedó en '${newItem?.status}')`);
    failures++;
  }

  await browser.close();

  const delOrg = await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/organizations?id=eq.${orgId}`, { method: "DELETE", headers: svc });
  console.log("\ndelete org:", delOrg.status);
  const delUser = await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/auth/v1/admin/users/${userId}`, { method: "DELETE", headers: svc });
  console.log("delete user:", delUser.status);

  if (failures > 0) {
    console.error(`\n${failures} chequeo(s) fallaron`);
    process.exit(1);
  }
  console.log("\nTodos los chequeos del sistema de créditos pasaron.");
}

main().catch((e) => {
  console.error("FAILED:", e);
  process.exit(1);
});
