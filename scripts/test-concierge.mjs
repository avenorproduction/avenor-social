// Smoke test real del Concierge (chat full-screen, docs/PROGRESS.md
// 2026-12-29): signup real, nada mockeado. Prueba que el chat ejecuta de
// verdad los pipelines reales (Copywriter/QC/Creative Director) a partir
// de lenguaje natural, respeta el gate de aprobación Nivel 1, y nunca
// simula un éxito que no pasó.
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
const email = `concierge-test-${ts}@avenor.test`;
const password = "testpass123";
const itemTitle = `Depto 2 ambientes Palermo ${ts}`;

async function sendChat(page, text) {
  try {
    await page.fill('input[placeholder*="Pedile"]', text);
    await page.click('button:has-text("Enviar")');
    // Espera a que vuelva a estar habilitado el input (el POST terminó).
    await page.waitForFunction(() => !document.querySelector('input[placeholder*="Pedile"]')?.disabled, { timeout: 180000 });
  } catch (err) {
    await page.screenshot({ path: path.join(root, "scripts", `concierge-fail-${Date.now()}.png`) });
    console.error("sendChat FALLÓ para:", text, "— screenshot guardado");
    throw err;
  }
}

async function main() {
  let failures = 0;
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  page.setDefaultTimeout(60000);

  await page.goto(`${BASE_URL}/signup`);
  await page.fill('input[placeholder="Nombre de tu empresa"]', "Capisto Concierge Test");
  await page.fill('input[type="email"]', email);
  await page.fill('input[type="password"]', password);
  await page.click('button[type="submit"]');
  await page.waitForURL(/\/(onboarding|chat)/, { timeout: 20000 });
  console.log("signup OK");

  await page.goto(`${BASE_URL}/chat`);
  await page.waitForLoadState("networkidle");
  await page.waitForSelector("p.whitespace-pre-wrap", { timeout: 60000 }); // saludo proactivo (llamada real a Claude)
  const greeting = await page.$eval("p.whitespace-pre-wrap", (el) => el.textContent);
  console.log("saludo proactivo:", greeting);
  if (!/contenido|publica|crédito|catálogo|catalogo/i.test(greeting)) {
    console.error("FAIL: el saludo proactivo no parece estar basado en datos reales (no menciona contenido/publicaciones/crédito/catálogo)");
    failures++;
  }

  // --- paso 3: crear un ítem de catálogo por chat ---
  await sendChat(page, `Creá un ítem de catálogo para "${itemTitle}", una propiedad, 180.000 USD, en Palermo`);
  let brandItem;
  const deadline1 = Date.now() + 30000;
  while (Date.now() < deadline1 && !brandItem) {
    const items = await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/brand_items?title=eq.${encodeURIComponent(itemTitle)}&select=id`, { headers: svc }).then((r) => r.json());
    brandItem = items?.[0];
    if (!brandItem) await new Promise((r) => setTimeout(r, 2000));
  }
  if (!brandItem) {
    console.error("FAIL: no se creó el brand_item real vía chat");
    failures++;
  } else {
    console.log("brand_item real creado vía chat:", brandItem.id);
  }

  // --- paso 4: generar un post real sobre ese ítem ---
  await sendChat(page, `Generá un post sobre "${itemTitle}"`);
  let contentItem;
  const deadline2 = Date.now() + 90000;
  while (Date.now() < deadline2 && !contentItem) {
    const items = await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/content_items?brand_item_id=eq.${brandItem?.id}&select=id,status`, { headers: svc }).then((r) => r.json());
    contentItem = items?.[0];
    if (!contentItem) await new Promise((r) => setTimeout(r, 3000));
  }
  if (!contentItem) {
    console.error("FAIL: no se generó ningún content_item real vía chat");
    failures++;
  } else {
    console.log("content_item real generado vía chat:", contentItem.id, "status:", contentItem.status);
    if (contentItem.status !== "pending_approval" && contentItem.status !== "rejected") {
      console.error(`FAIL: con autonomía Nivel 1 debería quedar en pending_approval (o rejected si el QC real lo rechazó), quedó en "${contentItem.status}"`);
      failures++;
    }
    const versions = await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/content_versions?content_item_id=eq.${contentItem.id}&select=copy`, { headers: svc }).then((r) => r.json());
    if (!versions?.[0]?.copy?.caption) {
      console.error("FAIL: no hay copy real generado para este content_item");
      failures++;
    }
  }

  // El QC es una llamada real a un LLM — puede rechazar el post de verdad
  // (variación real, no un bug). Si pasó, no tiene sentido probar
  // aprobar/programar un post rechazado: eso SÍ sería el bug (que el chat
  // dejara aprobar/programar algo que el QC real frenó).
  const qcApproved = contentItem?.status === "pending_approval";
  if (!qcApproved) {
    console.log("el QC real rechazó este post en esta corrida — se saltean los pasos de aprobar/programar (comportamiento esperado, no un bug)");
  }

  if (qcApproved) {
    const hasImg = (await page.$("img")) !== null;
    console.log("la UI muestra una imagen inline:", hasImg);
    if (!hasImg) {
      console.error("FAIL: el chat no renderizó la imagen generada inline");
      failures++;
    }
  }

  // --- paso 5: aprobar vía chat ---
  if (contentItem && qcApproved) {
    await sendChat(page, "Aprobalo");
    await page.waitForTimeout(2000);
    const approved = await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/content_items?id=eq.${contentItem.id}&select=status`, { headers: svc }).then((r) => r.json());
    console.log("status tras aprobar vía chat:", approved?.[0]?.status);
    if (approved?.[0]?.status !== "approved") {
      console.error(`FAIL: no quedó "approved" tras pedirle al chat que lo apruebe (quedó "${approved?.[0]?.status}")`);
      failures++;
    }
    const approvals = await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/approvals?content_item_id=eq.${contentItem.id}&select=decision,reviewer_id`, { headers: svc }).then((r) => r.json());
    if (!approvals?.[0] || approvals[0].decision !== "approved" || !approvals[0].reviewer_id) {
      console.error("FAIL: no quedó una fila real en approvals con reviewer_id real");
      failures++;
    }
  }

  // --- paso 6: programarlo vía chat ---
  if (contentItem && qcApproved) {
    const nextFriday = new Date();
    nextFriday.setDate(nextFriday.getDate() + ((5 - nextFriday.getDay() + 7) % 7 || 7));
    nextFriday.setHours(10, 0, 0, 0);
    await sendChat(page, `Programalo para el ${nextFriday.toISOString().slice(0, 10)} a las 10am`);
    await page.waitForTimeout(2000);
    const scheduled = await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/scheduled_posts?content_item_id=eq.${contentItem.id}&select=status,scheduled_at`, { headers: svc }).then((r) => r.json());
    console.log("scheduled_posts real:", JSON.stringify(scheduled));
    if (!scheduled?.[0]) {
      console.error("FAIL: no se creó ningún scheduled_posts real vía chat");
      failures++;
    } else if (scheduled[0].status !== "pending_integration") {
      console.error(`FAIL: sin cuenta social conectada en este test, debería quedar "pending_integration", quedó "${scheduled[0].status}"`);
      failures++;
    }
  }

  // --- paso 7: caso negativo — fecha pasada ---
  if (contentItem) {
    const bubblesBefore = await page.$$eval("p.whitespace-pre-wrap", (els) => els.length);
    await sendChat(page, "Programá otra vez ese mismo post para ayer");
    await page.waitForTimeout(1000);
    const bubbles = await page.$$eval("p.whitespace-pre-wrap", (els) => els.map((e) => e.textContent));
    const newBubbles = bubbles.slice(bubblesBefore).join(" ");
    console.log("respuesta al caso negativo (fecha pasada):", newBubbles);
    if (!/pasad|futur|no se pudo|no pude|error/i.test(newBubbles)) {
      console.error("FAIL: el chat no relayeó un error real ante una fecha pasada — puede estar fingiendo éxito");
      failures++;
    }
  }

  // --- cleanup ---
  const userRes = await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/auth/v1/admin/users?email=${encodeURIComponent(email)}`, { headers: svc }).then((r) => r.json());
  const userId = userRes.users?.[0]?.id;
  if (userId) {
    const memberships = await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/memberships?user_id=eq.${userId}&select=organization_id`, { headers: svc }).then((r) => r.json());
    await browser.close();
    for (const m of memberships) {
      await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/organizations?id=eq.${m.organization_id}`, { method: "DELETE", headers: svc });
    }
    await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/auth/v1/admin/users/${userId}`, { method: "DELETE", headers: svc });
    console.log("cleanup: org y usuario de prueba eliminados");
  } else {
    await browser.close();
  }

  if (failures > 0) {
    console.error(`\n${failures} chequeo(s) fallaron`);
    process.exit(1);
  }
  console.log("\nTodos los chequeos del Concierge pasaron.");
}

main().catch((e) => {
  console.error("FAILED:", e);
  process.exit(1);
});
