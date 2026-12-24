// Smoke test real de Autonomía Nivel 3 (Fase 3 ítem 4): a diferencia de los
// demás test-*.mjs de este proyecto (que duplican la lógica del agente para
// no depender de Next.js), acá se maneja un browser real (Playwright) contra
// el dev server real — porque el gate de autonomía vive repartido entre
// Server Actions (content/actions.ts, brand-dna/actions.ts) y no tiene
// sentido reimplementarlo a mano sin arriesgarse a "testear la copia, no el
// código real". Esto SÍ ejercita el código de producción tal cual corre.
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
const email = `autonomy3-test-${ts}@avenor.test`;
const password = "testpass123";

async function main() {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  let failures = 0;

  // --- signup real ---
  await page.goto(`${BASE_URL}/signup`);
  await page.fill('input[placeholder="Nombre de tu empresa"]', "Capisto Autonomy3 Test");
  await page.fill('input[type="email"]', email);
  await page.fill('input[type="password"]', password);
  await page.click('button[type="submit"]');
  await page.waitForURL(/\/(onboarding|dashboard)/, { timeout: 20000 });
  console.log("signup OK");

  // --- subir Nivel de autonomía a 3, sin reglas restrictivas (presupuesto/frecuencia/horario sin configurar) ---
  await page.goto(`${BASE_URL}/brand-dna`);
  await page.waitForLoadState("networkidle");
  await page.click('button:has-text("Nivel 3")');
  await page.waitForSelector("text=Guardado", { timeout: 10000 });
  console.log("autonomy_level = 3 (RLS, vía UI real)");

  // --- catálogo: ítem real con precio real (fundamento para el chequeo de precio del gate) ---
  await page.goto(`${BASE_URL}/catalog`);
  await page.waitForLoadState("networkidle");
  await page.fill('input[placeholder*="Título"]', "Depto 3 ambientes en Belgrano");
  await page.fill('textarea[placeholder*="Descripción"]', "3 ambientes con cochera en Belgrano");
  await page.fill('input[placeholder*="Precio"]', "USD 180.000");
  await page.click('button:has-text("Agregar al catálogo")');
  await page.waitForTimeout(1500);

  // --- caso 1: post DESDE el catálogo, precio mencionado matchea el real -> debería auto-programarse ---
  // El QC tiene su propio juicio de LLM, independiente del gate de autonomía
  // que se quiere probar acá — a veces rechaza contenido real por motivos
  // propios (variabilidad normal del modelo, ya documentada en PROGRESS.md).
  // Un rechazo de QC no dice nada sobre si el gate de autonomía funciona:
  // se reintenta con un brief igual de real hasta que QC apruebe, para
  // aislar lo que este test efectivamente quiere verificar.
  let bodyText1 = "";
  for (let attempt = 1; attempt <= 3; attempt++) {
    await page.goto(`${BASE_URL}/content`);
    await page.waitForLoadState("networkidle");
    await page.selectOption("select", { index: 1 });
    await page.fill('input[placeholder*="Objetivo"]', "Anunciar la propiedad con su precio real");
    await page.fill('textarea[placeholder*="Brief"]', "Contá los datos reales del depto, incluido el precio USD 180.000, en tono simple y directo");
    await page.click('button:has-text("Generar")');
    await page.waitForSelector("text=/QC:|Costo real/", { timeout: 60000 }).catch(() => {});
    await page.waitForTimeout(2000);
    bodyText1 = await page.textContent("body");
    if (!bodyText1.includes("QC: rechazado")) break;
    console.log(`intento ${attempt}: QC rechazó este copy (motivo propio, no del gate) — reintentando con otro copy`);
  }
  console.log("\ncaso 1 (precio grounded) — resultado visible:", bodyText1.includes("programado automáticamente") ? "AUTO-PROGRAMADO" : bodyText1.includes("no auto-programó") ? "NO auto-programado" : "(sin señal clara en la UI)");
  console.log("snippet caso 1:", bodyText1.match(/Autonomía Nivel 3[\s\S]{0,200}/)?.[0] ?? "(no encontrado)");
  console.log("QC caso 1:", bodyText1.includes("QC: rechazado") ? "rechazado" : bodyText1.includes("esperando aprobación") ? "aprobado (esperando)" : "?");
  if (!bodyText1.includes("programado automáticamente")) {
    console.error("FAIL: con precio grounded en el brand_item y sin reglas restrictivas configuradas, Nivel 3 debería auto-programar");
    failures++;
  }

  // --- caso 2: post con precio NO grounded (inventado, no está en el catálogo) -> debe forzar pending_approval ---
  await page.goto(`${BASE_URL}/content`);
  await page.waitForLoadState("networkidle");
  await page.fill('input[placeholder*="Objetivo"]', "Anunciar otra propiedad con su precio");
  await page.fill('textarea[placeholder*="Brief"]', "Contá en tono profesional que hay un depto de 2 ambientes en Recoleta, con vista abierta, a USD 210.000");
  await page.click('button:has-text("Generar")');
  await page.waitForSelector("text=/QC:|Costo real/", { timeout: 60000 }).catch(() => {});
  await page.waitForTimeout(2000);
  const bodyText2 = await page.textContent("body");
  const forcedApproval = bodyText2.includes("no auto-programó este post");
  console.log("caso 2 (precio NO grounded) — resultado visible:", forcedApproval ? "forzó aprobación (correcto)" : "(no se ve el mensaje esperado — puede que QC lo haya rechazado antes de llegar al gate, revisar log)");
  if (!forcedApproval && !bodyText2.includes("QC: rechazado")) {
    console.error("FAIL: un precio inventado (no grounded) debería forzar pending_approval vía el gate, no auto-programarse");
    failures++;
  }

  // --- verificar en Calendar que el caso 1 quedó realmente programado ---
  await page.goto(`${BASE_URL}/calendar`);
  await page.waitForLoadState("networkidle");
  const calendarText = await page.textContent("body");
  console.log("\nCalendar tiene 'Belgrano':", calendarText.includes("Belgrano"));
  if (!calendarText.includes("Belgrano")) {
    console.error("FAIL: el post auto-programado del caso 1 no aparece en Calendar");
    failures++;
  }

  // --- verificar Activity Center: debe haber una corrida real de agent_key 'autonomy-gate' ---
  await page.goto(`${BASE_URL}/activity`);
  await page.waitForLoadState("networkidle");
  const activityText = await page.textContent("body");
  console.log("Activity Center menciona 'autonomy-gate':", activityText.includes("autonomy-gate"));
  if (!activityText.includes("autonomy-gate")) {
    console.error("FAIL: no se ve ninguna corrida de autonomy-gate en Activity Center — el gate debería quedar registrado como cualquier otro agente");
    failures++;
  }

  await browser.close();

  // --- cleanup real (service role) — mismo patrón que el resto de scripts/test-*.mjs ---
  const svcHeaders = { apikey: env.SUPABASE_SERVICE_ROLE_KEY, Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}` };
  const userRes = await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/auth/v1/admin/users?email=${encodeURIComponent(email)}`, { headers: svcHeaders }).then((r) => r.json());
  const userId = userRes.users?.[0]?.id;
  if (userId) {
    const memberships = await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/memberships?user_id=eq.${userId}&select=organization_id`, { headers: svcHeaders }).then((r) => r.json());
    for (const m of memberships) {
      await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/organizations?id=eq.${m.organization_id}`, { method: "DELETE", headers: svcHeaders });
    }
    await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/auth/v1/admin/users/${userId}`, { method: "DELETE", headers: svcHeaders });
    console.log("\ncleanup: org(s) y usuario de prueba eliminados");
  }

  if (failures > 0) {
    console.error(`\n${failures} chequeo(s) fallaron`);
    process.exit(1);
  }
  console.log("\nTodos los chequeos de Autonomía Nivel 3 pasaron.");
}

main().catch((e) => {
  console.error("FAILED:", e);
  process.exit(1);
});
