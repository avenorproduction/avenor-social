// Continúa la demo: login con el mismo usuario, genera un segundo post
// (texto libre, brief pensado para pasar QC sin problemas), lo aprueba,
// lo programa, y screenshotea Content Studio + Calendar con datos reales.
import { chromium } from "playwright";
import path from "node:path";

const outDir = process.argv[2];
const email = process.argv[3];
const password = process.argv[4];
if (!outDir || !email || !password) {
  console.error("uso: node demo-continue.mjs <outDir> <email> <password>");
  process.exit(1);
}
const BASE_URL = "http://localhost:3000";

async function shot(page, name) {
  const file = path.join(outDir, `${name}.png`);
  await page.screenshot({ path: file, fullPage: true });
  console.log("screenshot:", file);
}

async function main() {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });

  await page.goto(`${BASE_URL}/login`);
  await page.fill('input[type="email"]', email);
  await page.fill('input[type="password"]', password);
  await page.click('button[type="submit"]');
  await page.waitForURL(/\/dashboard/, { timeout: 20000 });
  console.log("login OK");

  await page.goto(`${BASE_URL}/content`);
  await page.waitForLoadState("networkidle");
  await page.fill('input[placeholder*="Objetivo"]', "Mostrar el día a día del equipo");
  await page.fill(
    'textarea[placeholder*="Brief"]',
    "Un post simple contando que el equipo hizo una recorrida por el barrio de Palermo esta semana para sacar fotos nuevas de las propiedades. Tono cercano, sin promesas ni urgencia, solo contar la novedad.",
  );
  await page.click('button:has-text("Generar")');
  await page.waitForSelector("text=/QC:|Costo real/", { timeout: 60000 }).catch(() => {});
  await page.waitForTimeout(2000);
  await page.reload();
  await page.waitForLoadState("networkidle");

  const approveBtn = await page.$('button:has-text("Aprobar")');
  if (approveBtn) {
    await approveBtn.click();
    await page.waitForTimeout(1500);
    console.log("aprobado");
  } else {
    console.log("QC volvió a rechazar o no se encontró el botón — se documenta igual, es un resultado real");
  }
  await page.reload();
  await page.waitForLoadState("networkidle");
  await shot(page, "11-content-studio-segundo-intento");

  const scheduleInput = await page.$('input[type="datetime-local"]');
  if (scheduleInput) {
    const future = new Date(Date.now() + 1000 * 60 * 60 * 24 * 3);
    await scheduleInput.fill(future.toISOString().slice(0, 16));
    await page.click('button:has-text("Programar")');
    await page.waitForTimeout(1500);
    console.log("programado");
  }
  await page.goto(`${BASE_URL}/calendar`);
  await page.waitForLoadState("networkidle");
  await shot(page, "12-calendar-con-post");

  await browser.close();
}

main().catch((e) => {
  console.error("FAILED:", e);
  process.exit(1);
});
