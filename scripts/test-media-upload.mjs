// Smoke test real de carga de fotos reales para brand_item_media (Fase 2
// ítem 4, cerrada ahora que el Video Producer las necesita): browser real
// (Playwright), sube un archivo de imagen de verdad (no un mock) a
// Content Studio/Catálogo y confirma que termina en Storage real.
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
const email = `media-upload-test-${ts}@avenor.test`;
const password = "testpass123";

// 1x1 PNG rojo real, no un archivo vacío — bytes reales de un PNG válido.
const REAL_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

async function main() {
  let failures = 0;
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });

  await page.goto(`${BASE_URL}/signup`);
  await page.fill('input[placeholder="Nombre de tu empresa"]', "Capisto Media Test");
  await page.fill('input[type="email"]', email);
  await page.fill('input[type="password"]', password);
  await page.click('button[type="submit"]');
  await page.waitForURL(/\/(onboarding|dashboard)/, { timeout: 20000 });

  await page.goto(`${BASE_URL}/catalog`);
  await page.waitForLoadState("networkidle");
  await page.fill('input[placeholder*="Título"]', "Depto con foto real");
  await page.fill('textarea[placeholder*="Descripción"]', "Ítem de prueba con foto real adjunta");
  await page.click('button:has-text("Agregar al catálogo")');
  await page.waitForTimeout(1500);
  await page.reload();
  await page.waitForLoadState("networkidle");

  const tmpFile = path.join(root, "scripts", `test-photo-${ts}.png`);
  fs.writeFileSync(tmpFile, REAL_PNG);
  try {
    await page.click('button:has-text("Agregar foto real")');
    const fileInput = await page.$('input[type="file"]');
    await fileInput.setInputFiles(tmpFile);
    await page.waitForTimeout(2000);

    const userRes = await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/auth/v1/admin/users?email=${encodeURIComponent(email)}`, { headers: svc }).then((r) => r.json());
    const userId = userRes.users?.[0]?.id;
    const memberships = await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/memberships?user_id=eq.${userId}&select=organization_id`, { headers: svc }).then((r) => r.json());
    const orgId = memberships[0].organization_id;
    const brands = await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/brands?organization_id=eq.${orgId}&select=id`, { headers: svc }).then((r) => r.json());
    const brandId = brands[0].id;
    const items = await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/brand_items?brand_id=eq.${brandId}&select=id`, { headers: svc }).then((r) => r.json());
    const brandItemId = items[0].id;
    const media = await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/brand_item_media?brand_item_id=eq.${brandItemId}&select=*`, { headers: svc }).then((r) => r.json());
    console.log("brand_item_media real en la base:", JSON.stringify(media));
    if (media.length !== 1 || media[0].kind !== "photo") {
      console.error("FAIL: no se creó la fila de brand_item_media esperada");
      failures++;
    }

    // confirmar que el objeto de Storage realmente existe (descarga real con service role)
    if (media[0]) {
      const download = await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/brand-media/${media[0].storage_key}`, {
        headers: { apikey: env.SUPABASE_SERVICE_ROLE_KEY, Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}` },
      });
      console.log("descarga real del objeto de Storage:", download.status, download.headers.get("content-type"));
      if (!download.ok) {
        console.error("FAIL: el objeto no existe de verdad en el bucket brand-media");
        failures++;
      }
    }

    // --- eliminar la foto desde la UI real y confirmar que desaparece de la base ---
    await page.hover("img");
    await page.click('button[title="Eliminar foto"]');
    await page.waitForTimeout(1500);
    const mediaAfterDelete = await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/brand_item_media?brand_item_id=eq.${brandItemId}&select=id`, { headers: svc }).then((r) => r.json());
    console.log("brand_item_media tras eliminar:", JSON.stringify(mediaAfterDelete));
    if (mediaAfterDelete.length !== 0) {
      console.error("FAIL: la foto no se eliminó de verdad");
      failures++;
    }

    await browser.close();
    for (const m of memberships) {
      await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/organizations?id=eq.${m.organization_id}`, { method: "DELETE", headers: svc });
    }
    if (userId) await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/auth/v1/admin/users/${userId}`, { method: "DELETE", headers: svc });
    console.log("cleanup: org y usuario de prueba eliminados");
  } finally {
    fs.unlinkSync(tmpFile);
  }

  if (failures > 0) {
    console.error(`\n${failures} chequeo(s) fallaron`);
    process.exit(1);
  }
  console.log("\nTodos los chequeos de carga de fotos reales pasaron.");
}

main().catch((e) => {
  console.error("FAILED:", e);
  process.exit(1);
});
