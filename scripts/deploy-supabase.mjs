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

const { EASYPANEL_URL, EASYPANEL_API_KEY } = loadEnvLocal();
if (!EASYPANEL_URL || !EASYPANEL_API_KEY) {
  console.error("missing EASYPANEL_URL or EASYPANEL_API_KEY in .env.local");
  process.exit(1);
}

const secrets = JSON.parse(fs.readFileSync(path.join(__dirname, "generated-secrets.json"), "utf8"));

const DOMAIN = "avenor-social.2-25-120-117.sslip.io";
const PUBLIC_URL = `https://${DOMAIN}`;

const envLines = [
  `POSTGRES_PASSWORD=${secrets.POSTGRES_PASSWORD}`,
  `JWT_SECRET=${secrets.JWT_SECRET}`,
  `ANON_KEY=${secrets.ANON_KEY}`,
  `SERVICE_ROLE_KEY=${secrets.SERVICE_ROLE_KEY}`,
  `SUPABASE_PUBLISHABLE_KEY=`,
  `SUPABASE_SECRET_KEY=`,
  `JWT_KEYS=`,
  `JWT_JWKS=`,
  `DASHBOARD_USERNAME=${secrets.DASHBOARD_USERNAME}`,
  `DASHBOARD_PASSWORD=${secrets.DASHBOARD_PASSWORD}`,
  `SECRET_KEY_BASE=${secrets.SECRET_KEY_BASE}`,
  `VAULT_ENC_KEY=${secrets.VAULT_ENC_KEY}`,
  `PG_META_CRYPTO_KEY=${secrets.PG_META_CRYPTO_KEY}`,
  `LOGFLARE_PUBLIC_ACCESS_TOKEN=${secrets.LOGFLARE_PUBLIC_ACCESS_TOKEN}`,
  `LOGFLARE_PRIVATE_ACCESS_TOKEN=${secrets.LOGFLARE_PRIVATE_ACCESS_TOKEN}`,
  `S3_PROTOCOL_ACCESS_KEY_ID=${secrets.S3_PROTOCOL_ACCESS_KEY_ID}`,
  `S3_PROTOCOL_ACCESS_KEY_SECRET=${secrets.S3_PROTOCOL_ACCESS_KEY_SECRET}`,
  ``,
  `SUPABASE_PUBLIC_URL=${PUBLIC_URL}`,
  `API_EXTERNAL_URL=${PUBLIC_URL}`,
  ``,
  `POSTGRES_HOST=db`,
  `POSTGRES_DB=postgres`,
  `POSTGRES_PORT=5432`,
  ``,
  `POOLER_PROXY_PORT_TRANSACTION=6543`,
  `POOLER_DEFAULT_POOL_SIZE=20`,
  `POOLER_MAX_CLIENT_CONN=100`,
  `POOLER_TENANT_ID=avenor-social`,
  `POOLER_DB_POOL_SIZE=5`,
  ``,
  `STUDIO_DEFAULT_ORGANIZATION=Avenor Social`,
  `STUDIO_DEFAULT_PROJECT=avenor-social`,
  `OPENAI_API_KEY=`,
  ``,
  `SITE_URL=${PUBLIC_URL}`,
  `ADDITIONAL_REDIRECT_URLS=`,
  `JWT_EXPIRY=3600`,
  `DISABLE_SIGNUP=false`,
  ``,
  `MAILER_URLPATHS_CONFIRMATION="/auth/v1/verify"`,
  `MAILER_URLPATHS_INVITE="/auth/v1/verify"`,
  `MAILER_URLPATHS_RECOVERY="/auth/v1/verify"`,
  `MAILER_URLPATHS_EMAIL_CHANGE="/auth/v1/verify"`,
  ``,
  `ENABLE_EMAIL_SIGNUP=true`,
  // No SMTP provider configured yet (no real mail service in this stack) -> autoconfirm
  // so email signup is actually usable during infra bring-up. MUST flip to false and
  // configure real SMTP_* vars before onboarding real customers (see docs/PROGRESS.md).
  `ENABLE_EMAIL_AUTOCONFIRM=true`,
  `SMTP_ADMIN_EMAIL=admin@example.com`,
  `SMTP_HOST=supabase-mail`,
  `SMTP_PORT=2500`,
  `SMTP_USER=fake_mail_user`,
  `SMTP_PASS=fake_mail_password`,
  `SMTP_SENDER_NAME=avenor-social`,
  `ENABLE_ANONYMOUS_USERS=false`,
  ``,
  `ENABLE_PHONE_SIGNUP=true`,
  `ENABLE_PHONE_AUTOCONFIRM=true`,
  ``,
  `GLOBAL_S3_BUCKET=stub`,
  `REGION=stub`,
  `STORAGE_TENANT_ID=stub`,
  ``,
  `FUNCTIONS_VERIFY_JWT=false`,
  ``,
  `PGRST_DB_SCHEMAS=public,storage,graphql_public`,
  `PGRST_DB_MAX_ROWS=1000`,
  `PGRST_DB_EXTRA_SEARCH_PATH=public`,
  ``,
  `DOCKER_SOCKET_LOCATION=/var/run/docker.sock`,
  `GOOGLE_PROJECT_ID=GOOGLE_PROJECT_ID`,
  `GOOGLE_PROJECT_NUMBER=GOOGLE_PROJECT_NUMBER`,
  ``,
  `KONG_HTTP_PORT=8000`,
  `KONG_HTTPS_PORT=8443`,
  `ANON_KEY_ASYMMETRIC=`,
  `SERVICE_ROLE_KEY_ASYMMETRIC=`,
  ``,
  `IMGPROXY_AUTO_WEBP=true`,
].join("\n");

async function call(endpoint, body) {
  const res = await fetch(`${EASYPANEL_URL}/api/${endpoint}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${EASYPANEL_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const text = await res.text();
  console.log(`${endpoint} -> HTTP ${res.status}`, text.length < 200 ? text : `(${text.length} chars)`);
  return { status: res.status, text };
}

const step = process.argv[2];

if (step === "env") {
  await call("updateComposeEnv", { projectName: "avenor-social", serviceName: "supabase", env: envLines });
} else if (step === "deploy") {
  await call("deployComposeService", { projectName: "avenor-social", serviceName: "supabase" });
} else {
  console.error("usage: node deploy-supabase.mjs [env|deploy]");
  process.exit(1);
}
