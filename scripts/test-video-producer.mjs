// Smoke test real del Video Producer (Fase 3 ítem 2): browser real
// (Playwright), sube una foto real, genera un reel real — llamada real a
// Anthropic (elección de movimiento de cámara) + llamada real a fal.ai
// (Kling v3 Pro, cuesta plata de verdad, ~$0.56 por corrida) — y confirma
// que el video termina en nuestro propio Storage, no solo en fal.ai.
import { chromium } from "playwright";
import sharp from "sharp";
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
const email = `video-producer-test-${ts}@avenor.test`;
const password = "testpass123";

// Foto real de verdad (no un placeholder vacío) — un JPEG real ya en 9:16
// (900x1600, como una foto de celular real) generado acá mismo con sharp,
// para no depender de un archivo externo. Un gradiente simple, pero son
// píxeles reales de un archivo JPEG real, no un mock. 9:16 directo para que
// el recorte del Video Producer no la achique por debajo del mínimo de
// 300x300 que exige fal.ai (bug real encontrado en vivo con fotos cuadradas).
async function makeRealJpeg() {
  const width = 900;
  const height = 1600;
  const buffer = Buffer.alloc(width * height * 3);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 3;
      buffer[i] = Math.floor((x / width) * 255);
      buffer[i + 1] = Math.floor((y / height) * 255);
      buffer[i + 2] = 150;
    }
  }
  return sharp(buffer, { raw: { width, height, channels: 3 } }).jpeg({ quality: 85 }).toBuffer();
}

async function main() {
  let failures = 0;
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });

  await page.goto(`${BASE_URL}/signup`);
  await page.fill('input[placeholder="Nombre de tu empresa"]', "Capisto Video Test");
  await page.fill('input[type="email"]', email);
  await page.fill('input[type="password"]', password);
  await page.click('button[type="submit"]');
  await page.waitForURL(/\/(onboarding|dashboard)/, { timeout: 20000 });
  console.log("signup OK");

  // --- catálogo: ítem real con foto real ---
  await page.goto(`${BASE_URL}/catalog`);
  await page.waitForLoadState("networkidle");
  await page.fill('input[placeholder*="Título"]', "Depto con foto real para video");
  await page.fill('textarea[placeholder*="Descripción"]', "2 ambientes luminosos, ideal para el reel de prueba");
  await page.click('button:has-text("Agregar al catálogo")');
  await page.waitForTimeout(1500);
  await page.reload();
  await page.waitForLoadState("networkidle");

  const tmpFile = path.join(root, "scripts", `test-video-photo-${ts}.jpg`);
  fs.writeFileSync(tmpFile, await makeRealJpeg());
  try {
    await page.click('button:has-text("Agregar foto real")');
    const fileInput = await page.$('input[type="file"]');
    await fileInput.setInputFiles(tmpFile);
    await page.waitForTimeout(2000);
    console.log("foto real subida al catálogo");

    // --- generar un reel real desde ese ítem ---
    await page.goto(`${BASE_URL}/content`);
    await page.waitForLoadState("networkidle");
    await page.locator("select").nth(0).selectOption({ index: 1 }); // catálogo
    await page.locator("select").nth(1).selectOption("reel"); // kind
    await page.fill('input[placeholder*="Objetivo"]', "Mostrar la propiedad en movimiento");
    await page.fill('textarea[placeholder*="Brief"]', "Un reel simple mostrando la propiedad real cargada en el catálogo");
    await page.click('button:has-text("Generar")');
    console.log("esperando generación real de video (puede tardar 1-3 minutos reales)...");
    const deadline = Date.now() + 5 * 60 * 1000;
    let done = false;
    while (Date.now() < deadline && !done) {
      await page.waitForTimeout(3000);
      const hasVideoTag = (await page.$("video")) !== null;
      const hasErrorText = (await page.textContent("body")).includes("No se pudo generar el diseño");
      done = hasVideoTag || hasErrorText;
    }
    if (!done) {
      console.error("FAIL: timeout esperando que termine la generación del video");
      failures++;
    }

    const hasVideo = (await page.$("video")) !== null;
    const bodyText = await page.textContent("body");
    console.log("la UI muestra un <video>:", hasVideo);
    if (!hasVideo) {
      console.error("FAIL: no se generó ningún video —", bodyText.match(/No se pudo generar el diseño:[^<]*/)?.[0] ?? "(sin mensaje de error visible)");
      failures++;
    }

    // --- verificar contra la base real: content_assets kind=video, cost_events reales para video-producer ---
    const userRes = await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/auth/v1/admin/users?email=${encodeURIComponent(email)}`, { headers: svc }).then((r) => r.json());
    const userId = userRes.users?.[0]?.id;
    const memberships = await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/memberships?user_id=eq.${userId}&select=organization_id`, { headers: svc }).then((r) => r.json());
    const orgId = memberships[0].organization_id;
    const brands = await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/brands?organization_id=eq.${orgId}&select=id`, { headers: svc }).then((r) => r.json());
    const brandId = brands[0].id;

    const runs = await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/agent_runs?brand_id=eq.${brandId}&agent_key=eq.video-producer&select=*`, { headers: svc }).then((r) => r.json());
    console.log("agent_runs de video-producer:", JSON.stringify(runs.map((r) => ({ status: r.status, cost_usd: r.cost_usd, output: r.output }))));
    if (runs.length !== 1 || runs[0].status !== "succeeded") {
      console.error("FAIL: no quedó un agent_run de video-producer exitoso");
      failures++;
    }
    if (!(Number(runs[0]?.cost_usd) > 0)) {
      console.error("FAIL: el agent_run de video-producer no tiene un costo real > 0");
      failures++;
    }

    const contentItems = await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/content_items?brand_id=eq.${brandId}&kind=eq.reel&select=id`, { headers: svc }).then((r) => r.json());
    const videoAssets = await fetch(
      `${env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/content_assets?kind=eq.video&content_version_id=in.(${
        (
          await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/content_versions?content_item_id=in.(${contentItems.map((c) => c.id).join(",")})&select=id`, { headers: svc }).then((r) => r.json())
        ).map((v) => v.id).join(",") || "00000000-0000-0000-0000-000000000000"
      })&select=*`,
      { headers: svc },
    ).then((r) => r.json());
    console.log("content_assets kind=video reales:", JSON.stringify(videoAssets));
    if (videoAssets.length !== 1) {
      console.error("FAIL: no se creó exactamente 1 content_assets de kind=video");
      failures++;
    } else {
      const download = await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/content-assets/${videoAssets[0].storage_key}`, {
        headers: { apikey: env.SUPABASE_SERVICE_ROLE_KEY, Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}` },
      });
      console.log("descarga real del video desde NUESTRO storage:", download.status, download.headers.get("content-type"), download.headers.get("content-length"), "bytes");
      if (!download.ok || download.headers.get("content-type") !== "video/mp4") {
        console.error("FAIL: el video no está realmente en nuestro bucket content-assets como video/mp4");
        failures++;
      }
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
  console.log("\nTodos los chequeos del Video Producer pasaron.");
}

main().catch((e) => {
  console.error("FAILED:", e);
  process.exit(1);
});
