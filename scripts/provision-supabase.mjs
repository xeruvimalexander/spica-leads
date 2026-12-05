// Создаёт (или находит) проект Supabase, применяет миграцию, выключает регистрацию и пишет .env.local.
// Запуск: node --env-file=.secrets.local scripts/provision-supabase.mjs
// Печатает только статусы и имена ключей — никаких значений.
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { mergeEnvFile, need } from "./envfile.mjs";

const TOKEN = need("SUPABASE_ACCESS_TOKEN", process.env.SUPABASE_ACCESS_TOKEN);
const API = "https://api.supabase.com/v1";
const PROJECT_NAME = "spica-leads";
const REGION = "eu-central-1";

async function api(method, path, body) {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: { Authorization: `Bearer ${TOKEN}`, "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {}
  if (!res.ok) {
    // Сообщение API без значений ключей (ответы с ключами здесь только при успехе).
    const message = data && typeof data.message === "string" ? data.message : "";
    throw new Error(`${method} ${path} → HTTP ${res.status} ${message}`.trim());
  }
  return data;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let orgs = await api("GET", "/organizations");
if (!orgs.length) {
  console.log("в аккаунте нет организаций — создаю «spica» (бесплатный план)");
  orgs = [await api("POST", "/organizations", { name: "spica" })];
}
console.log(`организаций: ${orgs.length}, используем: ${orgs[0].name}`);

const projects = await api("GET", "/projects");
let project = projects.find((p) => p.name === PROJECT_NAME);
if (project) {
  console.log(`проект ${PROJECT_NAME} уже есть (${project.region}, ${project.status})`);
} else {
  const active = projects.filter((p) => p.status === "ACTIVE_HEALTHY").length;
  console.log(`создаю проект ${PROJECT_NAME} в ${REGION} (активных проектов сейчас: ${active})`);
  project = await api("POST", "/projects", {
    name: PROJECT_NAME,
    organization_id: orgs[0].id ?? orgs[0].slug,
    region: REGION,
    db_pass: randomBytes(24).toString("base64url"),
  });
}
const ref = project.id ?? project.ref;

for (let i = 0; ; i++) {
  const p = await api("GET", `/projects/${ref}`);
  if (p.status === "ACTIVE_HEALTHY") break;
  if (i > 60) throw new Error(`проект не поднялся за 10 минут (статус ${p.status})`);
  if (i % 3 === 0) console.log(`жду запуска проекта… (${p.status})`);
  await sleep(10_000);
}
console.log("проект запущен");

const keys = await api("GET", `/projects/${ref}/api-keys?reveal=true`);
const pick = (...preds) => {
  for (const pred of preds) {
    const k = keys.find(pred);
    if (k?.api_key) return k;
  }
  return null;
};
const publishable = pick((k) => k.type === "publishable", (k) => k.name === "anon");
const secret = pick((k) => k.type === "secret", (k) => k.name === "service_role");
if (!publishable || !secret) throw new Error(`не нашёл ключи (есть: ${keys.map((k) => k.name).join(", ")})`);
console.log(`ключи: publishable=${publishable.name}, secret=${secret.name}`);

// Миграция (один раз).
const [{ exists }] = await api("POST", `/projects/${ref}/database/query`, {
  query: "select to_regclass('public.leads') is not null as exists",
});
if (exists) {
  console.log("миграция уже применена");
} else {
  const sql = readFileSync(new URL("../supabase/migrations/0001_leads.sql", import.meta.url), "utf8");
  await api("POST", `/projects/${ref}/database/query`, { query: sql });
  console.log("миграция 0001_leads применена");
}

await api("PATCH", `/projects/${ref}/config/auth`, {
  disable_signup: true,
  external_anonymous_users_enabled: false,
});
console.log("Auth: регистрация и анонимные входы выключены");

const written = mergeEnvFile(".env.local", {
  SUPABASE_URL: `https://${ref}.supabase.co`,
  SUPABASE_PUBLISHABLE_KEY: publishable.api_key,
  SUPABASE_SECRET_KEY: secret.api_key,
  RATE_LIMIT_SALT: randomBytes(32).toString("base64url"),
});
console.log(`.env.local обновлён: ${written.join(", ")}`);
