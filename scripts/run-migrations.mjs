import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, "..");
const secrets = JSON.parse(fs.readFileSync(path.join(__dirname, "generated-secrets.json"), "utf8"));

const client = new pg.Client({
  host: "2.25.120.117",
  port: 5433, // acceso directo temporal al contenedor db, ver docs/PROGRESS.md
  user: "postgres",
  password: secrets.POSTGRES_PASSWORD,
  database: "postgres",
  ssl: false,
});

const migrationsDir = path.join(root, "supabase", "migrations");
const files = fs.readdirSync(migrationsDir).filter((f) => f.endsWith(".sql")).sort();

await client.connect();
console.log("connected to postgres");

for (const file of files) {
  const sql = fs.readFileSync(path.join(migrationsDir, file), "utf8");
  console.log(`--- applying ${file} ---`);
  try {
    await client.query(sql);
    console.log(`OK: ${file}`);
  } catch (err) {
    console.error(`FAILED: ${file}:`, err.message);
    await client.end();
    process.exit(1);
  }
}

await client.end();
console.log("all migrations applied");
