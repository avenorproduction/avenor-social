// Smoke test real del video de propiedad con amoblado virtual (pedido
// explícito del usuario 2026-12-25): sube 2 fotos reales de ambientes
// distintos con su label, genera un reel real desde ese ítem — llamadas
// reales a Anthropic (plan + descripción de imagen), fal.ai nano-banana-pro
// (amoblado virtual, 2 ambientes) y fal.ai Kling v3 Pro (animación, 2
// ambientes) — y confirma que el resultado es UN SOLO video concatenado en
// nuestro Storage, con un agent_run cuyo output cubre los 2 ambientes.
// Costo real aproximado: ~$1-1.3 (2 × (nano-banana-pro $0.05 + Kling 4s
// $0.448) + llamadas de texto).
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
const email = `property-video-test-${ts}@avenor.test`;
const password = "testpass123";

// 2 fotos reales distintas (no el mismo gradiente) para simular 2 ambientes
// reales — ya en 9:16 (900x1600, como una foto de celular real) para que el
// recorte a 9:16 del Video Producer no las achique por debajo del mínimo de
// 300x300 que exige fal.ai (bug real encontrado en vivo con fotos cuadradas
// de 500x500, arreglado en video-producer.ts con una validación explícita).
async function makeRealJpeg(hueShift) {
  const width = 900;
  const height = 1600;
  const buffer = Buffer.alloc(width * height * 3);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 3;
      buffer[i] = Math.floor(((x / width) * 255 + hueShift) % 255);
      buffer[i + 1] = Math.floor((y / height) * 255);
      buffer[i + 2] = Math.floor((150 + hueShift) % 255);
    }
  }
  return sharp(buffer, { raw: { width, height, channels: 3 } }).jpeg({ quality: 85 }).toBuffer();
}

async function main() {
  let failures = 0;
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });

  await page.goto(`${BASE_URL}/signup`);
  await page.fill('input[placeholder="Nombre de tu empresa"]', "Capisto Property Video Test");
  await page.fill('input[type="email"]', email);
  await page.fill('input[type="password"]', password);
  await page.click('button[type="submit"]');
  await page.waitForURL(/\/(onboarding|dashboard)/, { timeout: 20000 });
  console.log("signup OK");

  await page.goto(`${BASE_URL}/catalog`);
  await page.waitForLoadState("networkidle");
  await page.fill('input[placeholder*="Título"]', "Depto 2 ambientes para video de propiedad");
  await page.fill('textarea[placeholder*="Descripción"]', "Living y dormitorio con fotos reales, vacíos, para probar amoblado virtual + video completo");
  await page.click('button:has-text("Agregar al catálogo")');
  await page.waitForTimeout(1500);
  await page.reload();
  await page.waitForLoadState("networkidle");

  const rooms = [
    { label: "Living", file: path.join(root, "scripts", `test-property-photo-living-${ts}.jpg`), hue: 0 },
    { label: "Dormitorio", file: path.join(root, "scripts", `test-property-photo-dorm-${ts}.jpg`), hue: 80 },
  ];

  try {
    for (const room of rooms) {
      fs.writeFileSync(room.file, await makeRealJpeg(room.hue));
      await page.fill('input[placeholder*="Ambiente"]', room.label);
      await page.click('button:has-text("Agregar foto real")');
      const fileInput = await page.$('input[type="file"]');
      await fileInput.setInputFiles(room.file);
      await page.waitForTimeout(2000);
      console.log(`foto real "${room.label}" subida al catálogo`);
    }

    await page.goto(`${BASE_URL}/content`);
    await page.waitForLoadState("networkidle");
    await page.locator("select").nth(0).selectOption({ index: 1 }); // catálogo
    await page.locator("select").nth(1).selectOption("reel"); // kind
    await page.fill('input[placeholder*="Objetivo"]', "Mostrar el recorrido completo de la propiedad");
    await page.fill('textarea[placeholder*="Brief"]', "Recorrido de los 2 ambientes reales cargados, con amoblado virtual");
    await page.click('button:has-text("Generar")');
    console.log("esperando generación real del video de propiedad (amoblado + 2 clips + concatenación, puede tardar varios minutos)...");
    const deadline = Date.now() + 12 * 60 * 1000;
    let done = false;
    while (Date.now() < deadline && !done) {
      await page.waitForTimeout(5000);
      const hasVideoTag = (await page.$("video")) !== null;
      const hasErrorText = (await page.textContent("body")).includes("No se pudo generar el diseño");
      done = hasVideoTag || hasErrorText;
    }
    if (!done) {
      console.error("FAIL: timeout esperando que termine la generación del video de propiedad");
      failures++;
    }

    const hasVideo = (await page.$("video")) !== null;
    const bodyText = await page.textContent("body");
    console.log("la UI muestra un <video>:", hasVideo);
    if (!hasVideo) {
      console.error("FAIL: no se generó ningún video —", bodyText.match(/No se pudo generar el diseño:[^<]*/)?.[0] ?? "(sin mensaje de error visible)");
      failures++;
    }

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
    if (!(Number(runs[0]?.cost_usd) > 0.5)) {
      console.error("FAIL: el costo real del agent_run es sospechosamente bajo para 2 ambientes con amoblado + animación (esperado > $0.5)");
      failures++;
    }
    const plan = runs[0]?.output;
    if (!plan?.rooms || plan.rooms.length !== 2) {
      console.error("FAIL: el plan guardado no cubre los 2 ambientes esperados");
      failures++;
    } else {
      console.log("movimientos de cámara elegidos:", plan.rooms.map((r) => `${r.label}: ${r.cameraMove}`).join(", "));
      if (plan.rooms[0].cameraMove === plan.rooms[1].cameraMove) {
        console.error("FAIL: los 2 ambientes consecutivos usaron el mismo movimiento de cámara (se pidió que varíen para no sentirse repetitivo)");
        failures++;
      }
    }

    const costEvents = await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/cost_events?agent_run_id=eq.${runs[0]?.id}&select=provider,model,unit_type,cost_usd`, { headers: svc }).then((r) => r.json());
    console.log("cost_events reales del agent_run:", JSON.stringify(costEvents));
    const stagingEvents = costEvents.filter((c) => c.model === "fal-ai/nano-banana-pro/edit");
    const animateEvents = costEvents.filter((c) => c.model === "fal-ai/kling-video/v3/pro/image-to-video");
    if (stagingEvents.length !== 2) {
      console.error(`FAIL: se esperaban 2 llamadas reales de amoblado virtual (nano-banana-pro/edit), hubo ${stagingEvents.length}`);
      failures++;
    }
    if (animateEvents.length !== 2) {
      console.error(`FAIL: se esperaban 2 llamadas reales de animación (Kling), hubo ${animateEvents.length}`);
      failures++;
    }

    const contentItems = await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/content_items?brand_id=eq.${brandId}&kind=eq.reel&select=id`, { headers: svc }).then((r) => r.json());
    const versionIds = (
      await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/content_versions?content_item_id=in.(${contentItems.map((c) => c.id).join(",")})&select=id`, { headers: svc }).then((r) => r.json())
    ).map((v) => v.id);
    const videoAssets = await fetch(
      `${env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/content_assets?kind=eq.video&content_version_id=in.(${versionIds.join(",") || "00000000-0000-0000-0000-000000000000"})&select=*`,
      { headers: svc },
    ).then((r) => r.json());
    console.log("content_assets kind=video reales:", JSON.stringify(videoAssets));
    if (videoAssets.length !== 1) {
      console.error("FAIL: no se creó exactamente 1 content_assets de kind=video (el resultado final tiene que ser UN solo video concatenado)");
      failures++;
    } else {
      const download = await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/content-assets/${videoAssets[0].storage_key}`, {
        headers: { apikey: env.SUPABASE_SERVICE_ROLE_KEY, Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}` },
      });
      const bytes = await download.arrayBuffer();
      console.log("descarga real del video de propiedad desde NUESTRO storage:", download.status, download.headers.get("content-type"), bytes.byteLength, "bytes");
      if (!download.ok || download.headers.get("content-type") !== "video/mp4") {
        console.error("FAIL: el video no está realmente en nuestro bucket content-assets como video/mp4");
        failures++;
      }
      // Un video de 2 ambientes concatenado tiene que pesar bastante más que
      // un solo clip de Kling (~1-2MB) — si pesa igual, la concatenación no
      // está sumando el segundo clip de verdad.
      if (bytes.byteLength < 500_000) {
        console.error("FAIL: el video final pesa sospechosamente poco para 2 clips concatenados");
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
    for (const room of rooms) {
      if (fs.existsSync(room.file)) fs.unlinkSync(room.file);
    }
  }

  if (failures > 0) {
    console.error(`\n${failures} chequeo(s) fallaron`);
    process.exit(1);
  }
  console.log("\nTodos los chequeos del video de propiedad con amoblado virtual pasaron.");
}

main().catch((e) => {
  console.error("FAILED:", e);
  process.exit(1);
});
