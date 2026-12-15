// Применяет один SQL-файл миграции к проекту Supabase через Management API (одной транзакцией).
// Запуск: node --env-file=%USERPROFILE%\.spica\secrets.local --env-file=.env.local scripts/apply-migration.mjs supabase/migrations/0002_crm.sql
// Печатает только статус, никаких данных и ключей.
import { readFileSync } from "node:fs";
import { need } from "./envfile.mjs";

const TOKEN = need("SUPABASE_ACCESS_TOKEN", process.env.SUPABASE_ACCESS_TOKEN);
const url = need("SUPABASE_URL", process.env.SUPABASE_URL);
const file = process.argv[2];
if (!file || !/^supabase\/migrations\/\d{4}_[a-z_]+\.sql$/.test(file.replaceAll("\\", "/"))) {
  console.error("Укажите файл вида supabase/migrations/0002_crm.sql");
  process.exit(1);
}
const ref = new URL(url).hostname.split(".")[0];
const sql = readFileSync(file, "utf8");

const res = await fetch(`https://api.supabase.com/v1/projects/${ref}/database/query`, {
  method: "POST",
  headers: { Authorization: `Bearer ${TOKEN}`, "Content-Type": "application/json" },
  body: JSON.stringify({ query: `begin;\n${sql}\ncommit;` }),
});
if (!res.ok) {
  const text = await res.text();
  let message = "";
  try {
    message = JSON.parse(text).message ?? "";
  } catch {}
  console.error(`миграция НЕ применена: HTTP ${res.status} ${String(message).slice(0, 300)}`);
  process.exit(1);
}
console.log(`миграция ${file} применена`);
