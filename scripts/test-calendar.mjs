// Smoke test real del Calendar (Fase 2 ítem 6): reproduce schedulePost() y
// cancelScheduledPost() contra la base real con el token del usuario (RLS),
// incluyendo el caso que antes era imposible: programar sin tener una
// cuenta social conectada (social_account_id null, status
// 'pending_integration') — verifica que la migración
// 20261222000500_scheduled_posts_internal_only.sql realmente permite esto
// y que el constraint sigue bloqueando una fila 'scheduled' sin cuenta.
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

async function main() {
  const ts = Date.now();
  const email = `calendar-test-${ts}@avenor.test`;
  const signupRes = await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/auth/v1/signup`, {
    method: "POST",
    headers: { apikey: env.NEXT_PUBLIC_SUPABASE_ANON_KEY, "Content-Type": "application/json" },
    body: JSON.stringify({ email, password: "testpass123", data: { company_name: "Capisto Calendar Test" } }),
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
  const userHeaders = { apikey: env.NEXT_PUBLIC_SUPABASE_ANON_KEY, Authorization: `Bearer ${userToken}`, "Content-Type": "application/json" };
  const svcHeaders = { apikey: env.SUPABASE_SERVICE_ROLE_KEY, Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`, "Content-Type": "application/json" };

  let failures = 0;

  // content_item ya "approved" (simula que ya pasó Copywriter+QC+aprobación humana)
  const contentItemRes = await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/content_items`, {
    method: "POST",
    headers: { ...userHeaders, Prefer: "return=representation" },
    body: JSON.stringify({ brand_id: brandId, kind: "post", status: "approved" }),
  }).then((r) => r.json());
  const contentItemId = contentItemRes[0]?.id;
  console.log("content_item approved (RLS):", contentItemId);

  // caso 1: NO se puede programar un content_item que no está approved
  const draftItemRes = await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/content_items`, {
    method: "POST",
    headers: { ...userHeaders, Prefer: "return=representation" },
    body: JSON.stringify({ brand_id: brandId, kind: "post", status: "draft" }),
  }).then((r) => r.json());
  const draftItemId = draftItemRes[0]?.id;
  // (la validación de "status !== approved" vive en schedulePost() del Server Action, no en la DB —
  // acá se verifica el camino feliz de la DB; la regla de negocio ya la ejerce test de approval/contenido)
  console.log("content_item draft (control, no se programa):", draftItemId);

  // caso 2: programar SIN cuenta social real — social_account_id null, status pending_integration
  const scheduledAt = new Date(Date.now() + 1000 * 60 * 60 * 24 * 3).toISOString(); // +3 días
  const scheduleRes = await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/scheduled_posts`, {
    method: "POST",
    headers: { ...userHeaders, Prefer: "return=representation" },
    body: JSON.stringify({ content_item_id: contentItemId, social_account_id: null, scheduled_at: scheduledAt, status: "pending_integration" }),
  });
  const scheduleBody = await scheduleRes.json();
  console.log("\nscheduled_posts sin cuenta social (debe funcionar ahora):", scheduleRes.status, JSON.stringify(scheduleBody));
  if (!scheduleRes.ok) {
    console.error("FAIL: programar sin social_account_id debería funcionar después de la migración 20261222000500 — el schema original ya preveía 'pending_integration' para este caso");
    failures++;
  }
  const scheduledPostId = scheduleBody[0]?.id;

  await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/content_items?id=eq.${contentItemId}`, {
    method: "PATCH",
    headers: userHeaders,
    body: JSON.stringify({ status: "scheduled" }),
  });
  const check1 = await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/content_items?id=eq.${contentItemId}&select=status`, { headers: userHeaders }).then((r) => r.json());
  console.log("content_items.status tras programar:", check1[0]?.status);
  if (check1[0]?.status !== "scheduled") {
    console.error("FAIL: content_items.status no pasó a 'scheduled'");
    failures++;
  }

  // caso 3: el constraint SÍ debe seguir bloqueando status='scheduled' sin social_account_id (solo 'pending_integration' está exento)
  const badRes = await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/scheduled_posts`, {
    method: "POST",
    headers: userHeaders,
    body: JSON.stringify({ content_item_id: draftItemId, social_account_id: null, scheduled_at: scheduledAt, status: "scheduled" }),
  });
  console.log("\nscheduled_posts status='scheduled' sin cuenta (debe FALLAR por el constraint):", badRes.status);
  if (badRes.ok) {
    console.error("FAIL: el constraint scheduled_posts_account_required_unless_pending no bloqueó un status='scheduled' sin social_account_id");
    failures++;
  }

  // caso 4: cancelar — igual que cancelScheduledPost()
  const cancelRes = await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/scheduled_posts?id=eq.${scheduledPostId}`, { method: "DELETE", headers: userHeaders });
  console.log("\ncancelar (delete scheduled_posts, RLS):", cancelRes.status);
  await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/content_items?id=eq.${contentItemId}`, {
    method: "PATCH",
    headers: userHeaders,
    body: JSON.stringify({ status: "approved" }),
  });
  const check2 = await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/content_items?id=eq.${contentItemId}&select=status`, { headers: userHeaders }).then((r) => r.json());
  console.log("content_items.status tras cancelar:", check2[0]?.status);
  if (check2[0]?.status !== "approved") {
    console.error("FAIL: content_items.status no volvió a 'approved' tras cancelar la programación");
    failures++;
  }
  const checkGone = await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/scheduled_posts?id=eq.${scheduledPostId}&select=id`, { headers: userHeaders }).then((r) => r.json());
  if (checkGone.length !== 0) {
    console.error("FAIL: el scheduled_post cancelado todavía existe");
    failures++;
  }

  console.log("\n--- cleanup ---");
  const delOrg = await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/organizations?id=eq.${orgId}`, { method: "DELETE", headers: svcHeaders });
  console.log("delete org:", delOrg.status);
  const delUser = await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/auth/v1/admin/users/${userId}`, { method: "DELETE", headers: svcHeaders });
  console.log("delete user:", delUser.status);

  if (failures > 0) {
    console.error(`\n${failures} chequeo(s) fallaron`);
    process.exit(1);
  }
  console.log("\nTodos los chequeos de Calendar pasaron.");
}

main().catch((e) => {
  console.error("FAILED:", e);
  process.exit(1);
});
