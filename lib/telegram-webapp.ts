import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";

// Проверка initData из Telegram Mini App (core.telegram.org/bots/webapps#validating-data-received-via-the-mini-app).
// Всё, что знаем о пользователе, берём ТОЛЬКО из проверенной строки.

export type TgUser = { id: number; firstName: string; lastName?: string; username?: string };
export type InitDataResult =
  | { ok: true; user: TgUser; authDate: number }
  | { ok: false; reason: "malformed" | "bad_hash" | "expired" };

const MAX_LEN = 4096;
const FUTURE_SKEW_SEC = 60;

export function verifyInitData(
  raw: unknown,
  botToken: string,
  opts: { now: number; maxAgeSec: number },
): InitDataResult {
  if (typeof raw !== "string" || raw.length === 0 || raw.length > MAX_LEN || !botToken) {
    return { ok: false, reason: "malformed" };
  }

  let params: URLSearchParams;
  try {
    params = new URLSearchParams(raw);
  } catch {
    return { ok: false, reason: "malformed" };
  }

  const fields = new Map<string, string>();
  for (const [key, value] of params) {
    if (fields.has(key)) return { ok: false, reason: "malformed" };
    fields.set(key, value);
  }

  const hash = fields.get("hash");
  if (!hash || !/^[0-9a-f]{64}$/.test(hash)) return { ok: false, reason: "malformed" };
  fields.delete("hash");

  const dataCheckString = [...fields.keys()]
    .sort()
    .map((k) => `${k}=${fields.get(k)}`)
    .join("\n");
  const secret = createHmac("sha256", "WebAppData").update(botToken).digest();
  const expected = createHmac("sha256", secret).update(dataCheckString).digest();
  if (!timingSafeEqual(expected, Buffer.from(hash, "hex"))) return { ok: false, reason: "bad_hash" };

  const authDate = Number(fields.get("auth_date"));
  if (!Number.isInteger(authDate) || authDate <= 0) return { ok: false, reason: "malformed" };
  if (opts.now - authDate > opts.maxAgeSec || authDate - opts.now > FUTURE_SKEW_SEC) {
    return { ok: false, reason: "expired" };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(fields.get("user") ?? "");
  } catch {
    return { ok: false, reason: "malformed" };
  }
  if (typeof parsed !== "object" || parsed === null) return { ok: false, reason: "malformed" };
  const u = parsed as Record<string, unknown>;
  if (!Number.isSafeInteger(u.id) || (u.id as number) <= 0 || typeof u.first_name !== "string") {
    return { ok: false, reason: "malformed" };
  }

  const user: TgUser = { id: u.id as number, firstName: u.first_name };
  if (typeof u.last_name === "string" && u.last_name) user.lastName = u.last_name;
  if (typeof u.username === "string" && u.username) user.username = u.username;
  return { ok: true, user, authDate };
}

/** Имя для CRM: «Имя Фамилия», 2..80 символов и хотя бы одна буква, иначе «Клиент Telegram». */
export function tgDisplayName(user: TgUser): string {
  const full = [user.firstName, user.lastName ?? ""]
    .map((s) => s.trim())
    .filter(Boolean)
    .join(" ");
  const cut = Array.from(full).slice(0, 80).join("").trim();
  if (Array.from(cut).length < 2 || !/\p{L}/u.test(cut)) return "Клиент Telegram";
  return cut;
}

/** Достаёт и проверяет заголовок X-Telegram-Init-Data. Возраст по умолчанию — 1 час. */
export function verifyRequest(req: Request, maxAgeSec = 3600): InitDataResult {
  const token = process.env.TELEGRAM_BOT_TOKEN ?? "";
  return verifyInitData(req.headers.get("x-telegram-init-data"), token, {
    now: Math.floor(Date.now() / 1000),
    maxAgeSec,
  });
}
