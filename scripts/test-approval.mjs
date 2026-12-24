// Smoke test real del sistema de aprobación (docs/AI_AGENTS.md § niveles,
// Nivel 1): reproduce submitApproval() de src/app/(app)/content/actions.ts
// contra la base real, con el token del usuario (RLS), sin mocks. Dos
// casos: aprobar y rechazar un content_item en pending_approval, y un
// tercer caso negativo (no se puede aprobar algo que no está esperando
// aprobación).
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
  const email = `approval-test-${ts}@avenor.test`;
  const signupRes = await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/auth/v1/signup`, {
    method: "POST",
    headers: { apikey: env.NEXT_PUBLIC_SUPABASE_ANON_KEY, "Content-Type": "application/json" },
    body: JSON.stringify({ email, password: "testpass123", data: { company_name: "Capisto Approval Test" } }),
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

  async function createContentItem(status) {
    const res = await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/content_items`, {
      method: "POST",
      headers: { ...userHeaders, Prefer: "return=representation" },
      body: JSON.stringify({ brand_id: brandId, kind: "post", status }),
    }).then((r) => r.json());
    return res[0]?.id;
  }

  async function submitApproval(contentItemId, decision, comment) {
    const itemRes = await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/content_items?id=eq.${contentItemId}&select=status`, { headers: userHeaders }).then((r) => r.json());
    const status = itemRes[0]?.status;
    if (status !== "pending_approval") {
      return { ok: false, error: `Este contenido no está esperando aprobación (estado actual: ${status})` };
    }
    const approvalRes = await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/approvals`, {
      method: "POST",
      headers: userHeaders,
      body: JSON.stringify({ content_item_id: contentItemId, reviewer_id: userId, decision, comment: comment || null }),
    });
    if (!approvalRes.ok) return { ok: false, error: await approvalRes.text() };
    const updateRes = await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/content_items?id=eq.${contentItemId}`, {
      method: "PATCH",
      headers: userHeaders,
      body: JSON.stringify({ status: decision }),
    });
    if (!updateRes.ok) return { ok: false, error: await updateRes.text() };
    return { ok: true };
  }

  let failures = 0;

  // --- Caso 1: aprobar ---
  {
    const id = await createContentItem("pending_approval");
    const result = await submitApproval(id, "approved", "Se ve bien, dale");
    console.log("\n--- caso 1: aprobar ---", JSON.stringify(result));
    if (!result.ok) { console.error("FAIL: se esperaba poder aprobar"); failures++; }
    const check = await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/content_items?id=eq.${id}&select=status`, { headers: userHeaders }).then((r) => r.json());
    console.log("status en DB:", check[0]?.status);
    if (check[0]?.status !== "approved") { console.error("FAIL: status no quedó en 'approved'"); failures++; }
    const approvalCheck = await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/approvals?content_item_id=eq.${id}&select=decision,comment,reviewer_id`, { headers: userHeaders }).then((r) => r.json());
    console.log("approvals row:", JSON.stringify(approvalCheck[0]));
    if (approvalCheck[0]?.decision !== "approved" || approvalCheck[0]?.reviewer_id !== userId) { console.error("FAIL: la fila de approvals no quedó bien"); failures++; }
  }

  // --- Caso 2: rechazar ---
  {
    const id = await createContentItem("pending_approval");
    const result = await submitApproval(id, "rejected", "El tono no es el de la marca");
    console.log("\n--- caso 2: rechazar ---", JSON.stringify(result));
    if (!result.ok) { console.error("FAIL: se esperaba poder rechazar"); failures++; }
    const check = await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/content_items?id=eq.${id}&select=status`, { headers: userHeaders }).then((r) => r.json());
    console.log("status en DB:", check[0]?.status);
    if (check[0]?.status !== "rejected") { console.error("FAIL: status no quedó en 'rejected'"); failures++; }
  }

  // --- Caso 3: no se puede aprobar algo que no está en pending_approval ---
  {
    const id = await createContentItem("draft");
    const result = await submitApproval(id, "approved");
    console.log("\n--- caso 3: aprobar un draft (debe fallar) ---", JSON.stringify(result));
    if (result.ok) { console.error("FAIL: no debería poder aprobarse un content_item en estado 'draft'"); failures++; }
    const check = await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/content_items?id=eq.${id}&select=status`, { headers: userHeaders }).then((r) => r.json());
    if (check[0]?.status !== "draft") { console.error("FAIL: el status de un intento inválido no debería haber cambiado"); failures++; }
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
  console.log("\nTodos los chequeos del sistema de aprobación pasaron.");
}

main().catch((e) => {
  console.error("FAILED:", e);
  process.exit(1);
});
