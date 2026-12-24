// Smoke test real de "SaaS genérico por rubro" (2026-12-24): una marca de
// gastronomía (no inmobiliaria) tiene que poder configurar su Brand DNA,
// cargar su catálogo (un plato, no una propiedad) y generar un post real
// — sin que ningún check constraint ni validación de Zod se lo impida, y
// sin ninguna mención espuria a "propiedad"/"inmobiliaria" en el resultado.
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
const email = `industry-test-${ts}@avenor.test`;
const password = "testpass123";

async function main() {
  let failures = 0;
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });

  await page.goto(`${BASE_URL}/signup`);
  await page.fill('input[placeholder="Nombre de tu empresa"]', "La Parrilla de Juan");
  await page.fill('input[type="email"]', email);
  await page.fill('input[type="password"]', password);
  await page.click('button[type="submit"]');
  await page.waitForURL(/\/(onboarding|dashboard)/, { timeout: 20000 });
  console.log("signup OK (negocio de gastronomía, no inmobiliaria)");

  // --- Brand DNA: elegir rubro "Gastronomía" vía el quick-pick real ---
  await page.goto(`${BASE_URL}/brand-dna`);
  await page.waitForLoadState("networkidle");
  await page.click('button:has-text("Gastronomía")');
  await page.click('button:has-text("Guardar")');
  await page.waitForSelector("text=Guardado", { timeout: 10000 });
  console.log("Brand DNA guardado con rubro 'gastronomy'");

  const userRes = await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/auth/v1/admin/users?email=${encodeURIComponent(email)}`, { headers: svc }).then((r) => r.json());
  const userId = userRes.users?.[0]?.id;
  const memberships = await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/memberships?user_id=eq.${userId}&select=organization_id`, { headers: svc }).then((r) => r.json());
  const orgId = memberships[0].organization_id;
  const brands = await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/brands?organization_id=eq.${orgId}&select=id,industry`, { headers: svc }).then((r) => r.json());
  const brandId = brands[0].id;
  console.log("brands.industry real en la base:", brands[0].industry);
  if (brands[0].industry !== "gastronomy") {
    console.error("FAIL: brands.industry no quedó sincronizado con 'gastronomy'");
    failures++;
  }
  const profile = await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/brand_profiles?brand_id=eq.${brandId}&select=data`, { headers: svc }).then((r) => r.json());
  console.log("brand_profiles.data.industry real en la base:", profile[0]?.data?.industry);
  if (profile[0]?.data?.industry !== "gastronomy") {
    console.error("FAIL: brand_profiles.data.industry no quedó en 'gastronomy'");
    failures++;
  }

  // --- catálogo: un plato, no una propiedad ---
  await page.goto(`${BASE_URL}/catalog`);
  await page.waitForLoadState("networkidle");
  await page.click('button:has-text("Producto")');
  await page.fill('input[placeholder*="Título"]', "Bife de chorizo con papas");
  await page.fill('textarea[placeholder*="Descripción"]', "400g de bife de chorizo a la parrilla con papas rústicas");
  await page.fill('input[placeholder*="Precio"]', "ARS 18.000");
  await page.click('button:has-text("Agregar al catálogo")');
  await page.waitForTimeout(1500);
  console.log("plato cargado en el catálogo (item_type: product)");

  // --- generar un post real desde ese ítem ---
  await page.goto(`${BASE_URL}/content`);
  await page.waitForLoadState("networkidle");
  await page.selectOption("select", { index: 1 });
  await page.fill('input[placeholder*="Objetivo"]', "Promocionar el plato estrella del menú");
  await page.fill('textarea[placeholder*="Brief"]', "Contá los datos reales del plato, en tono apetitoso");
  await page.click('button:has-text("Generar")');
  await page.waitForSelector("text=/QC:|Costo real/", { timeout: 60000 }).catch(() => {});
  await page.waitForTimeout(2000);
  const bodyText = await page.textContent("body");
  const mentionsFood = /bife|chorizo|parrilla/i.test(bodyText);
  const mentionsRealEstateStuff = /inmobiliaria|propiedad|ambientes|m2|m²/i.test(bodyText);
  console.log("el copy generado menciona el plato real:", mentionsFood);
  console.log("el copy generado NO menciona nada de inmobiliaria:", !mentionsRealEstateStuff);
  if (!mentionsFood) {
    console.error("FAIL: el Copywriter no usó los datos reales del plato cargado");
    failures++;
  }
  if (mentionsRealEstateStuff) {
    console.error("FAIL: el copy generado para un negocio de gastronomía menciona algo de inmobiliaria — señal de un prompt con sesgo hardcodeado");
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
  console.log("\nTodos los chequeos de 'SaaS genérico por rubro' pasaron.");
}

main().catch((e) => {
  console.error("FAILED:", e);
  process.exit(1);
});
