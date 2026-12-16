// Создаёт проект Vercel, кладёт переменные окружения (Sensitive) и деплоит в production через REST API.
// Загружаются ТОЛЬКО файлы из белого списка — секреты (*.local, .env*) физически не могут попасть в деплой.
// Запуск: node --env-file=%USERPROFILE%\.spica\secrets.local scripts/vercel-deploy.mjs
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { need, readEnvFile } from "./envfile.mjs";

const TOKEN = need("VERCEL_TOKEN", process.env.VERCEL_TOKEN);
const API = "https://api.vercel.com";
const PROJECT = "spica-leads";
const ENV_KEYS = [
  "SUPABASE_URL",
  "SUPABASE_PUBLISHABLE_KEY",
  "SUPABASE_SECRET_KEY",
  "TELEGRAM_BOT_TOKEN",
  "TELEGRAM_CHAT_ID",
  "RATE_LIMIT_SALT",
  "GEMINI_API_KEY",
  "GEMINI_OCR_MODEL",
  "CF_ACCOUNT_ID",
  "CF_AI_TOKEN",
  "CF_IMAGE_MODEL",
];
// Больше не используются — удаляются из проекта Vercel, если остались с прошлых деплоев.
const OBSOLETE_KEYS = ["ANTHROPIC_API_KEY", "GEMINI_IMAGE_MODEL", "CLAUDE_OCR_MODEL"];
const ALLOW_DIRS = ["app", "components", "lib", "public"];
const ALLOW_FILES = ["proxy.ts", "package.json", "package-lock.json", "next.config.ts", "tsconfig.json", "vercel.json"];
const FORBIDDEN = [/\.local$/, /(^|\/)\.env/, /(^|\/)\.secrets/, /(^|\/)\.admin/, /^scripts\//, /^supabase\//, /^docs\//];

async function api(method, path, body, extraHeaders = {}) {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: { Authorization: `Bearer ${TOKEN}`, ...extraHeaders, ...(body && !Buffer.isBuffer(body) ? { "Content-Type": "application/json" } : {}) },
    body: body ? (Buffer.isBuffer(body) ? body : JSON.stringify(body)) : undefined,
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const err = new Error(`${method} ${path.split("?")[0]} → HTTP ${res.status} ${data?.error?.code ?? ""}`.trim());
    err.status = res.status;
    throw err;
  }
  return data;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// 1. Кто мы
const { user } = await api("GET", "/v2/user");
console.log(`Vercel: ${user.username}`);

// 2. Проект
let project;
try {
  project = await api("GET", `/v9/projects/${PROJECT}`);
  console.log(`проект ${PROJECT} уже есть`);
} catch (e) {
  if (e.status !== 404) throw e;
  project = await api("POST", "/v11/projects", { name: PROJECT, framework: "nextjs" });
  console.log(`проект ${PROJECT} создан`);
}

// 3. Переменные окружения (значения из .env.local, тип sensitive — их не прочитать из дашборда)
// Ключи ИИ-провайдеров лежат в файле секретов вне проекта (передаётся через --env-file), остальное — в .env.local.
const local = readEnvFile(".env.local");
const env = Object.fromEntries(ENV_KEYS.map((k) => [k, local[k] || process.env[k] || ""]));
// Ключи ИИ можно добавить позже: без них соответствующий блок честно пишет «временно недоступно».
const OPTIONAL = new Set(["TELEGRAM_BOT_TOKEN", "TELEGRAM_CHAT_ID", "GEMINI_API_KEY", "GEMINI_OCR_MODEL", "CF_ACCOUNT_ID", "CF_AI_TOKEN", "CF_IMAGE_MODEL"]);
if (Boolean(env.CF_ACCOUNT_ID) !== Boolean(env.CF_AI_TOKEN)) need("CF_ACCOUNT_ID и CF_AI_TOKEN (нужны оба)", "");
if (env.CF_ACCOUNT_ID && !/^[0-9a-f]{32}$/.test(env.CF_ACCOUNT_ID)) need("CF_ACCOUNT_ID (32 hex-символа)", "");
const existingEnv = await api("GET", `/v9/projects/${project.id}/env`);
for (const e of existingEnv.envs ?? []) {
  if (OBSOLETE_KEYS.includes(e.key)) {
    await api("DELETE", `/v9/projects/${project.id}/env/${e.id}`);
    console.log(`удалена устаревшая переменная ${e.key}`);
  }
}
for (const key of ENV_KEYS) if (!OPTIONAL.has(key)) need(`${key} в .env.local`, env[key]);
for (const key of ENV_KEYS.filter((k) => env[k])) {
  await api("POST", `/v10/projects/${project.id}/env?upsert=true`, {
    key,
    value: env[key],
    type: "sensitive",
    target: ["production"],
  });
}
console.log(`переменные окружения (production, sensitive): ${ENV_KEYS.filter((k) => env[k]).join(", ")}`);

// 4. Файлы из белого списка
function walk(dir) {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    return statSync(full).isDirectory() ? walk(full) : [full];
  });
}
const files = [...ALLOW_DIRS.flatMap((d) => walk(d)), ...ALLOW_FILES].map((p) => relative(".", p).split(sep).join("/"));
const bad = files.filter((f) => FORBIDDEN.some((re) => re.test(f)));
if (bad.length) throw new Error(`в список загрузки попали запрещённые файлы: ${bad.join(", ")}`);

const manifest = [];
for (const file of files) {
  const data = readFileSync(file);
  const sha = createHash("sha1").update(data).digest("hex");
  await api("POST", "/v2/files", data, {
    "Content-Type": "application/octet-stream",
    "x-vercel-digest": sha,
    "Content-Length": String(data.length),
  });
  manifest.push({ file, sha, size: data.length });
}
console.log(`загружено файлов: ${manifest.length}`);

// 5. Деплой в production
let deployment = await api("POST", "/v13/deployments", {
  name: PROJECT,
  project: project.id,
  target: "production",
  files: manifest,
  projectSettings: { framework: "nextjs" },
});
console.log(`деплой ${deployment.id} создан, жду сборку…`);

for (let i = 0; ; i++) {
  deployment = await api("GET", `/v13/deployments/${deployment.id}`);
  if (deployment.readyState === "READY") break;
  if (["ERROR", "CANCELED"].includes(deployment.readyState)) {
    console.error(`деплой упал: ${deployment.readyState} ${deployment.errorCode ?? ""} ${deployment.errorMessage ?? ""}`);
    process.exit(3);
  }
  if (i > 90) throw new Error("сборка идёт дольше 15 минут");
  if (i % 3 === 0) console.log(`  состояние: ${deployment.readyState}`);
  await sleep(10_000);
}
console.log(`деплой READY: https://${deployment.url}`);

// 6. Проверка: в деплое нет запрещённых файлов
const tree = await api("GET", `/v6/deployments/${deployment.id}/files`);
const names = [];
(function collect(nodes, prefix) {
  for (const n of nodes ?? []) {
    const path = prefix ? `${prefix}/${n.name}` : n.name;
    if (n.type === "directory") collect(n.children, path);
    else names.push(path);
  }
})(tree, "");
const leaked = names.filter((f) => FORBIDDEN.some((re) => re.test(f.replace(/^src\//, ""))));
console.log(leaked.length ? `!!! В ДЕПЛОЕ ЛИШНИЕ ФАЙЛЫ: ${leaked.join(", ")}` : `файлы деплоя проверены (${names.length}): секретов нет`);

const aliases = (deployment.alias ?? []).map((a) => `https://${a}`);
console.log(`адреса: ${aliases.join(" ") || "(alias ещё не назначен)"}`);
if (leaked.length) process.exit(4);
