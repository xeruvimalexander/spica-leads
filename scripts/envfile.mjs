// Мини-помощник для .env-файлов: читает и дописывает значения, ничего не печатая.
import { existsSync, readFileSync, writeFileSync } from "node:fs";

export function readEnvFile(path) {
  if (!existsSync(path)) return {};
  const out = {};
  for (const line of readFileSync(path, "utf8").split(/\r?\n/)) {
    const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (m) out[m[1]] = m[2].trim();
  }
  return out;
}

export function mergeEnvFile(path, updates) {
  const current = readEnvFile(path);
  const merged = { ...current, ...updates };
  const body = Object.entries(merged)
    .map(([k, v]) => `${k}=${v}`)
    .join("\n");
  writeFileSync(path, `${body}\n`, { encoding: "utf8", mode: 0o600 });
  return Object.keys(updates);
}

export function need(name, value) {
  if (!value) {
    console.error(`Нет значения ${name}. Заполните его и запустите снова.`);
    process.exit(1);
  }
  return value;
}
