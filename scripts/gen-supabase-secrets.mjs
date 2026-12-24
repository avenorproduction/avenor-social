import crypto from "node:crypto";
import fs from "node:fs";

function randHex(bytes) {
  return crypto.randomBytes(bytes).toString("hex");
}
function randBase64Url(bytes) {
  return crypto.randomBytes(bytes).toString("base64url");
}
function b64url(obj) {
  return Buffer.from(JSON.stringify(obj)).toString("base64url");
}
function signHS256(payload, secret) {
  const header = { alg: "HS256", typ: "JWT" };
  const unsigned = `${b64url(header)}.${b64url(payload)}`;
  const sig = crypto.createHmac("sha256", secret).update(unsigned).digest("base64url");
  return `${unsigned}.${sig}`;
}

const now = Math.floor(Date.now() / 1000);
const tenYears = now + 10 * 365 * 24 * 60 * 60;

const JWT_SECRET = randBase64Url(48); // > 32 chars required
const POSTGRES_PASSWORD = randBase64Url(24);
const DASHBOARD_PASSWORD = randBase64Url(18);
const SECRET_KEY_BASE = randHex(32); // 64 hex chars, matches example length
const VAULT_ENC_KEY = randBase64Url(24).slice(0, 32); // exactly 32 chars required
const PG_META_CRYPTO_KEY = randBase64Url(24).slice(0, 32);
const LOGFLARE_PUBLIC_ACCESS_TOKEN = randHex(24);
const LOGFLARE_PRIVATE_ACCESS_TOKEN = randHex(24);
const S3_PROTOCOL_ACCESS_KEY_ID = randHex(16);
const S3_PROTOCOL_ACCESS_KEY_SECRET = randHex(32);

const ANON_KEY = signHS256({ role: "anon", iss: "supabase", iat: now, exp: tenYears }, JWT_SECRET);
const SERVICE_ROLE_KEY = signHS256({ role: "service_role", iss: "supabase", iat: now, exp: tenYears }, JWT_SECRET);

const out = {
  POSTGRES_PASSWORD,
  JWT_SECRET,
  ANON_KEY,
  SERVICE_ROLE_KEY,
  DASHBOARD_USERNAME: "avenor",
  DASHBOARD_PASSWORD,
  SECRET_KEY_BASE,
  VAULT_ENC_KEY,
  PG_META_CRYPTO_KEY,
  LOGFLARE_PUBLIC_ACCESS_TOKEN,
  LOGFLARE_PRIVATE_ACCESS_TOKEN,
  S3_PROTOCOL_ACCESS_KEY_ID,
  S3_PROTOCOL_ACCESS_KEY_SECRET,
};

fs.writeFileSync(new URL("./generated-secrets.json", import.meta.url), JSON.stringify(out, null, 2));
console.log("written to scripts/generated-secrets.json (gitignored) — values not printed to stdout");
