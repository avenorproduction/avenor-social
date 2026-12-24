// Smoke test real del Quality Controller: pega directo contra Postgres real
// (vía RLS con el token del usuario) y, para el caso que llega al paso LLM,
// contra Anthropic real. Reproduce la lógica de src/lib/agents/qc.ts sin
// pasar por Next.js (mismo patrón que test-copywriter.mjs).
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import Anthropic from "@anthropic-ai/sdk";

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

const anthropic = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY });
const MODEL = "claude-haiku-5-5"; // mismo modelo que generateText usa para "qc.review"

const INSTAGRAM_CAPTION_HARD_LIMIT = 2200;

function runDeterministicChecks(copy, forbiddenWords) {
  if (!copy.title.trim() || !copy.caption.trim()) {
    return { approved: false, reason: "Falta título o caption" };
  }
  if (copy.caption.length > INSTAGRAM_CAPTION_HARD_LIMIT) {
    return { approved: false, reason: `El caption supera el límite de Instagram (${copy.caption.length}/${INSTAGRAM_CAPTION_HARD_LIMIT} caracteres)` };
  }
  const fullText = `${copy.title} ${copy.caption} ${copy.hashtags.join(" ")} ${copy.cta}`.toLowerCase();
  for (const word of forbiddenWords) {
    if (word.trim() && fullText.includes(word.trim().toLowerCase())) {
      return { approved: false, reason: `Contiene una palabra prohibida de la marca: "${word}"` };
    }
  }
  return { approved: true };
}

async function runLlmSecondOpinion(copy, brandName) {
  const system =
    `Sos un control de calidad de marketing. Te paso un copy generado para "${brandName}". ` +
    `Juzgá solo dos cosas: (1) ¿es coherente con una comunicación de marca profesional? (2) ¿promete o insinúa algo que suene engañoso o no verificable? ` +
    `Respondé ÚNICAMENTE con JSON: {"approved": boolean, "reason": string (en español, breve, solo si approved es false)}`;
  const response = await anthropic.messages.create({
    model: MODEL,
    system,
    max_tokens: 500, // bug real encontrado 2026-12-23: claude-haiku-5-5 emite extended thinking antes del JSON, 200 lo truncaba intermitentemente — ver comentario en src/lib/agents/qc.ts
    messages: [{ role: "user", content: JSON.stringify(copy) }],
  });
  const text = response.content.filter((b) => b.type === "text").map((b) => b.text).join("\n");
  const clean = text.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  const parsed = JSON.parse(clean);
  return parsed.approved === true ? { approved: true } : { approved: false, reason: parsed.reason || "El control de calidad no aprobó el contenido" };
}

async function main() {
  const ts = Date.now();
  const email = `qc-test-${ts}@avenor.test`;
  const signupRes = await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/auth/v1/signup`, {
    method: "POST",
    headers: { apikey: env.NEXT_PUBLIC_SUPABASE_ANON_KEY, "Content-Type": "application/json" },
    body: JSON.stringify({ email, password: "testpass123", data: { company_name: "Capisto QC Test" } }),
  }).then((r) => r.json());
  const userId = signupRes.id ?? signupRes.user?.id;
  console.log("user:", userId);

  const orgRes = await fetch(
    `${env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/memberships?user_id=eq.${userId}&select=organization_id`,
    { headers: { apikey: env.SUPABASE_SERVICE_ROLE_KEY, Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}` } },
  ).then((r) => r.json());
  const orgId = orgRes[0].organization_id;
  const brandRes = await fetch(
    `${env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/brands?organization_id=eq.${orgId}&select=id`,
    { headers: { apikey: env.SUPABASE_SERVICE_ROLE_KEY, Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}` } },
  ).then((r) => r.json());
  const brandId = brandRes[0].id;
  console.log("brand:", brandId);

  const tokenRes = await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: { apikey: env.NEXT_PUBLIC_SUPABASE_ANON_KEY, "Content-Type": "application/json" },
    body: JSON.stringify({ email, password: "testpass123" }),
  }).then((r) => r.json());
  const userToken = tokenRes.access_token;
  const userHeaders = {
    apikey: env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    Authorization: `Bearer ${userToken}`,
    "Content-Type": "application/json",
  };

  const brandName = "Capisto QC Test";
  const forbiddenWords = ["garantizado"];

  // set brand_profiles.data con forbiddenWords, como lo haría Brand DNA (RLS, usuario real)
  const profileRes = await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/brand_profiles`, {
    method: "POST",
    headers: { ...userHeaders, Prefer: "return=representation,resolution=merge-duplicates" },
    body: JSON.stringify({ brand_id: brandId, data: { name: brandName, forbiddenWords } }),
  });
  console.log("brand_profiles upsert:", profileRes.status, profileRes.ok ? "OK" : await profileRes.text());

  let failures = 0;

  // --- Caso 1: debe ser rechazado por el paso determinista (palabra prohibida) ---
  {
    const contentItemRes = await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/content_items`, {
      method: "POST",
      headers: { ...userHeaders, Prefer: "return=representation" },
      body: JSON.stringify({ brand_id: brandId, kind: "post", status: "draft" }),
    }).then((r) => r.json());
    const contentItemId = contentItemRes[0]?.id;

    const badCopy = {
      title: "Resultado garantizado",
      caption: "Con este tratamiento, resultado garantizado en 7 días.",
      hashtags: ["#oferta"],
      cta: "Compralo ya",
      variants: [],
    };
    const deterministic = runDeterministicChecks(badCopy, forbiddenWords);
    console.log("\n--- caso 1: palabra prohibida ---");
    console.log("veredicto determinista:", JSON.stringify(deterministic));
    if (deterministic.approved !== false) {
      console.error("FAIL: se esperaba rechazo determinista por palabra prohibida");
      failures++;
    } else {
      console.log("OK: rechazado determinista, el LLM nunca se llama (gating correcto)");
    }

    const newStatus = deterministic.approved ? "pending_approval" : "rejected";
    await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/content_items?id=eq.${contentItemId}`, {
      method: "PATCH",
      headers: userHeaders,
      body: JSON.stringify({ status: newStatus }),
    });
    const check1 = await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/content_items?id=eq.${contentItemId}&select=status`, { headers: userHeaders }).then((r) => r.json());
    console.log("content_items.status en DB:", check1[0]?.status);
    if (check1[0]?.status !== "rejected") {
      console.error("FAIL: content_items.status no quedó en 'rejected'");
      failures++;
    }
  }

  // --- Caso 2: pasa el determinista, se llama al LLM real (segunda opinión) ---
  {
    const contentItemRes = await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/content_items`, {
      method: "POST",
      headers: { ...userHeaders, Prefer: "return=representation" },
      body: JSON.stringify({ brand_id: brandId, kind: "post", status: "draft" }),
    }).then((r) => r.json());
    const contentItemId = contentItemRes[0]?.id;

    const goodCopy = {
      title: "Depto luminoso en Palermo",
      caption: "2 ambientes a 3 cuadras del subte, balcón al frente. Ideal para quien busca cercanía y luz natural.",
      hashtags: ["#palermo", "#inmobiliaria"],
      cta: "Agendá tu visita",
      variants: [],
    };
    const deterministic = runDeterministicChecks(goodCopy, forbiddenWords);
    console.log("\n--- caso 2: copy limpio, debe llegar al LLM ---");
    console.log("veredicto determinista:", JSON.stringify(deterministic));
    if (!deterministic.approved) {
      console.error("FAIL: se esperaba que el determinista aprobara este copy limpio");
      failures++;
    }

    const t0 = Date.now();
    const llmVerdict = await runLlmSecondOpinion(goodCopy, brandName);
    console.log(`veredicto LLM (${Date.now() - t0}ms):`, JSON.stringify(llmVerdict));
    if (llmVerdict.approved !== true) {
      console.error("FAIL: se esperaba que el LLM aprobara un copy limpio y profesional");
      failures++;
    }

    const newStatus = llmVerdict.approved ? "pending_approval" : "rejected";
    await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/content_items?id=eq.${contentItemId}`, {
      method: "PATCH",
      headers: userHeaders,
      body: JSON.stringify({ status: newStatus }),
    });
    const check2 = await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/content_items?id=eq.${contentItemId}&select=status`, { headers: userHeaders }).then((r) => r.json());
    console.log("content_items.status en DB:", check2[0]?.status);
    if (check2[0]?.status !== "pending_approval") {
      console.error("FAIL: content_items.status no quedó en 'pending_approval'");
      failures++;
    }
  }

  console.log("\n--- cleanup ---");
  const delOrg = await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/organizations?id=eq.${orgId}`, {
    method: "DELETE",
    headers: { apikey: env.SUPABASE_SERVICE_ROLE_KEY, Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}` },
  });
  console.log("delete org:", delOrg.status);
  const delUser = await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/auth/v1/admin/users/${userId}`, {
    method: "DELETE",
    headers: { apikey: env.SUPABASE_SERVICE_ROLE_KEY, Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}` },
  });
  console.log("delete user:", delUser.status);

  if (failures > 0) {
    console.error(`\n${failures} chequeo(s) fallaron`);
    process.exit(1);
  }
  console.log("\nTodos los chequeos de QC pasaron.");
}

main().catch((e) => {
  console.error("FAILED:", e);
  process.exit(1);
});
