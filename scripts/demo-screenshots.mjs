// Recorrido real en un browser de verdad (Playwright) contra el dev server
// local: signup real, cargar un ítem de catálogo real, generar un post real
// (Anthropic + render real), aprobarlo, programarlo, y screenshot de cada
// pantalla — para mostrarle al usuario el estado real de la app, no mocks.
import { chromium } from "playwright";
import path from "node:path";

const outDir = process.argv[2];
if (!outDir) {
  console.error("uso: node demo-screenshots.mjs <outDir>");
  process.exit(1);
}

const BASE_URL = "http://localhost:3000";
const ts = Date.now();
const email = `demo-${ts}@avenor.test`;
const password = "demopass123";

async function shot(page, name) {
  const file = path.join(outDir, `${name}.png`);
  await page.screenshot({ path: file, fullPage: true });
  console.log("screenshot:", file);
}

async function main() {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  page.on("console", (msg) => console.log("[browser console]", msg.type(), msg.text()));
  page.on("pageerror", (err) => console.log("[browser pageerror]", err.message));
  page.on("requestfailed", (req) => console.log("[browser requestfailed]", req.url(), req.failure()?.errorText));

  // --- signup real ---
  await page.goto(`${BASE_URL}/signup`);
  await page.waitForSelector("input[type=email], input[name=email]", { timeout: 15000 });
  const inputs = await page.$$("input");
  console.log("inputs en /signup:", await Promise.all(inputs.map((i) => i.getAttribute("name").catch(() => null))));

  await page.fill('input[placeholder="Nombre de tu empresa"]', "Capisto Demo");
  await page.fill('input[type="email"]', email);
  await page.fill('input[type="password"]', password);

  await page.click('button[type="submit"]');
  try {
    await page.waitForURL(/\/(onboarding|dashboard)/, { timeout: 20000 });
  } catch {
    const bodyText = await page.textContent("body");
    console.log("no navegó — posible error en el form:", bodyText?.slice(0, 300));
    throw new Error("signup no navegó");
  }
  console.log("signup OK, landed on:", page.url());

  // si cae en onboarding, saltarlo yendo directo a dashboard (el flujo ya se prueba en test-* scripts)
  await page.goto(`${BASE_URL}/dashboard`);
  await page.waitForLoadState("networkidle");
  await shot(page, "01-dashboard-vacio");

  // --- catálogo: cargar un ítem real ---
  await page.goto(`${BASE_URL}/catalog`);
  await page.waitForLoadState("networkidle");
  await page.click('button:has-text("Propiedad")');
  await page.fill('input[placeholder*="Título"]', "Depto 2 ambientes en Palermo");
  await page.fill('textarea[placeholder*="Descripción"]', "2 ambientes luminosos a 3 cuadras del subte, con balcón al frente");
  await page.fill('input[placeholder*="Precio"]', "USD 145.000");
  await page.fill('input[placeholder*="Ubicación"]', "Palermo, CABA");
  await page.click('button:has-text("Agregar al catálogo")');
  await page.waitForTimeout(1500);
  await shot(page, "02-catalogo");

  // --- content studio: generar un post real desde el ítem del catálogo ---
  await page.goto(`${BASE_URL}/content`);
  await page.waitForLoadState("networkidle");
  const hasSelect = await page.$("select");
  if (hasSelect) {
    await page.selectOption("select", { index: 1 });
  }
  await page.fill('input[placeholder*="Objetivo"]', "Anunciar la propiedad disponible");
  await page.fill('textarea[placeholder*="Brief"]', "Contá los datos reales del depto y generá ganas de visitarlo");
  await page.click('button:has-text("Generar")');
  console.log("esperando generación real (Copywriter + QC + Creative Director + render)...");
  await page.waitForSelector("text=/QC:|Costo real/", { timeout: 60000 }).catch(() => console.log("timeout esperando resultado visible, sigo igual"));
  await page.waitForTimeout(2000);
  await shot(page, "03-content-studio-generado");

  await page.reload();
  await page.waitForLoadState("networkidle");
  await shot(page, "04-content-studio-lista");

  // --- aprobar el contenido recién generado (si quedó pending_approval) ---
  const approveBtn = await page.$('button:has-text("Aprobar")');
  if (approveBtn) {
    await approveBtn.click();
    await page.waitForTimeout(1500);
    console.log("contenido aprobado");
  } else {
    console.log("no había botón Aprobar visible (el QC puede haber rechazado, o ya estaba aprobado)");
  }
  await page.reload();
  await page.waitForLoadState("networkidle");
  await shot(page, "05-content-studio-aprobado");

  // --- programar desde Content Studio si hay un ítem approved ---
  const scheduleInput = await page.$('input[type="datetime-local"]');
  if (scheduleInput) {
    const future = new Date(Date.now() + 1000 * 60 * 60 * 24 * 3);
    const value = future.toISOString().slice(0, 16);
    await scheduleInput.fill(value);
    await page.click('button:has-text("Programar")');
    await page.waitForTimeout(1500);
    console.log("post programado para", value);
  } else {
    console.log("no había input de programación visible");
  }
  await shot(page, "06-content-studio-programado");

  // --- calendar ---
  await page.goto(`${BASE_URL}/calendar`);
  await page.waitForLoadState("networkidle");
  await shot(page, "07-calendar");

  // --- dashboard con datos reales ---
  await page.goto(`${BASE_URL}/dashboard`);
  await page.waitForLoadState("networkidle");
  await shot(page, "08-dashboard-con-datos");

  // --- activity center ---
  await page.goto(`${BASE_URL}/activity`);
  await page.waitForLoadState("networkidle");
  await shot(page, "09-activity-center");

  // --- director ---
  await page.goto(`${BASE_URL}/director`);
  await page.waitForLoadState("networkidle");
  await shot(page, "10-director");

  await browser.close();
  console.log("\nemail de la demo (por si querés loguearte vos):", email, "/ password:", password);
}

main().catch((e) => {
  console.error("FAILED:", e);
  process.exit(1);
});
