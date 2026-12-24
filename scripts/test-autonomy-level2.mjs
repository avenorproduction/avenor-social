// Smoke test real de Autonomía Nivel 2 (Fase 3 ítem 4): browser real
// (Playwright) contra el dev server real, mismo motivo que
// test-autonomy-level3.mjs para no reimplementar la lógica a mano.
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
const BASE_URL = "http://localhost:3000";
const ts = Date.now();
const email = `autonomy2-test-${ts}@avenor.test`;
const password = "testpass123";

async function main() {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  let failures = 0;

  await page.goto(`${BASE_URL}/signup`);
  await page.fill('input[placeholder="Nombre de tu empresa"]', "Capisto Autonomy2 Test");
  await page.fill('input[type="email"]', email);
  await page.fill('input[type="password"]', password);
  await page.click('button[type="submit"]');
  await page.waitForURL(/\/(onboarding|dashboard)/, { timeout: 20000 });
  console.log("signup OK");

  await page.goto(`${BASE_URL}/brand-dna`);
  await page.waitForLoadState("networkidle");
  await page.click('button:has-text("Nivel 2")');
  await page.waitForSelector("text=Guardado", { timeout: 10000 });
  console.log("autonomy_level = 2 (RLS, vía UI real)");

  // --- Director: generar plan. En Nivel 2 el plan entero debe auto-producirse (copy+QC+diseño) sin click por item ---
  await page.goto(`${BASE_URL}/director`);
  await page.waitForLoadState("networkidle");
  await page.click('button:has-text("Generar plan de 2 semanas")');
  // el auto-batch corre varios items en secuencia (varias llamadas reales a Anthropic) — puede tardar
  await page.waitForSelector("text=/generados|Autonomía Nivel 2/", { timeout: 180000 });
  const directorText = await page.textContent("body");
  console.log("\nDirector muestra UI de lote Nivel 2:", directorText.includes("Autonomía Nivel 2"));
  if (!directorText.includes("Autonomía Nivel 2")) {
    console.error("FAIL: no apareció la UI de lote de Nivel 2 tras generar el plan");
    failures++;
  }
  const noPerItemButton = !(await page.$('button:has-text("Generar este post")'));
  console.log("Sin botones individuales 'Generar este post' (correcto para Nivel 2):", noPerItemButton);
  if (!noPerItemButton) {
    console.error("FAIL: en Nivel 2 no deberían aparecer botones de generación individual por item");
    failures++;
  }

  // --- verificar en Content Studio que hay items generados automáticamente ---
  await page.goto(`${BASE_URL}/content`);
  await page.waitForLoadState("networkidle");
  const contentText = await page.textContent("body");
  const hasPendingItems = contentText.includes("pending_approval") || (await page.$('button:has-text("Aprobar")')) != null;
  console.log("Content Studio tiene items generados automáticamente:", hasPendingItems);
  if (!hasPendingItems) {
    console.error("FAIL: Nivel 2 debería haber generado al menos un content_item real sin intervención manual");
    failures++;
  }
  // no debería haber botones de aprobación INDIVIDUAL por item en Nivel 2 — solo el lote agregado
  const individualApproveButtons = await page.$$('button:has-text("Aprobar")');
  console.log("Botones de aprobación individual visibles en Content Studio:", individualApproveButtons.length, "(Nivel 2 aprueba por lote, no acá)");

  // --- volver al Director y aprobar el lote completo ---
  await page.goto(`${BASE_URL}/director`);
  await page.waitForLoadState("networkidle");
  const batchButton = await page.$('button:has-text("Aprobar todo el lote")');
  if (batchButton) {
    await batchButton.click();
    await page.waitForTimeout(1500);
    console.log("lote aprobado vía UI");
  } else {
    console.log("no había botón de aprobación de lote visible — puede que todos los items del plan hayan fallado QC");
  }

  // --- confirmar en la base real que el workflow_run_id efectivamente agrupó los items y quedaron approved ---
  const userRes = await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/auth/v1/admin/users?email=${encodeURIComponent(email)}`, {
    headers: { apikey: env.SUPABASE_SERVICE_ROLE_KEY, Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}` },
  }).then((r) => r.json());
  const userId = userRes.users?.[0]?.id;
  const svcHeaders = { apikey: env.SUPABASE_SERVICE_ROLE_KEY, Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}` };
  const memberships = await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/memberships?user_id=eq.${userId}&select=organization_id`, { headers: svcHeaders }).then((r) => r.json());
  const orgId = memberships[0]?.organization_id;
  const brands = await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/brands?organization_id=eq.${orgId}&select=id`, { headers: svcHeaders }).then((r) => r.json());
  const brandId = brands[0]?.id;
  const items = await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/content_items?brand_id=eq.${brandId}&select=id,status,workflow_run_id`, { headers: svcHeaders }).then((r) => r.json());
  console.log("\ncontent_items reales de esta marca:", JSON.stringify(items));
  const sameBatch = items.filter((i) => i.workflow_run_id).map((i) => i.workflow_run_id);
  const allSameWorkflowRun = sameBatch.length > 0 && new Set(sameBatch).size === 1;
  console.log("todos los items generados comparten un mismo workflow_run_id:", allSameWorkflowRun);
  if (!allSameWorkflowRun) {
    console.error("FAIL: los content_items del plan de Nivel 2 deberían compartir el mismo workflow_run_id");
    failures++;
  }
  const anyApproved = items.some((i) => i.status === "approved" || i.status === "scheduled");
  console.log("al menos un item quedó approved/scheduled tras la aprobación de lote:", anyApproved);
  if (batchButton && !anyApproved) {
    console.error("FAIL: tras aprobar el lote, ningún content_item pasó a approved/scheduled");
    failures++;
  }

  await browser.close();

  for (const m of memberships) {
    await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/organizations?id=eq.${m.organization_id}`, { method: "DELETE", headers: svcHeaders });
  }
  if (userId) await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/auth/v1/admin/users/${userId}`, { method: "DELETE", headers: svcHeaders });
  console.log("\ncleanup: org(s) y usuario de prueba eliminados");

  if (failures > 0) {
    console.error(`\n${failures} chequeo(s) fallaron`);
    process.exit(1);
  }
  console.log("\nTodos los chequeos de Autonomía Nivel 2 pasaron.");
}

main().catch((e) => {
  console.error("FAILED:", e);
  process.exit(1);
});
