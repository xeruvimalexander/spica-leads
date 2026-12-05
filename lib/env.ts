import "server-only";

/** Читает обязательную переменную окружения. В ошибке — только имя переменной, без значения. */
export function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Не задана переменная окружения ${name}`);
  return value;
}

/** Публичный адрес сайта для ссылок в Telegram: только из env, никогда из заголовков запроса. */
export function getSiteUrl(): string | undefined {
  if (process.env.SITE_URL) return process.env.SITE_URL;
  const production = process.env.VERCEL_PROJECT_PRODUCTION_URL;
  return production ? `https://${production}` : undefined;
}
