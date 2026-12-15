import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { tgDisplayName, verifyInitData } from "@/lib/telegram-webapp";

const BOT = "123456:TEST-token";
const NOW = 1_800_000_000; // секунды

// Подписываем так, как это делает Telegram: secret = HMAC("WebAppData", token), hash = HMAC(secret, data_check_string).
function sign(fields: Record<string, string>, token = BOT): string {
  const dcs = Object.keys(fields)
    .sort()
    .map((k) => `${k}=${fields[k]}`)
    .join("\n");
  const secret = createHmac("sha256", "WebAppData").update(token).digest();
  const hash = createHmac("sha256", secret).update(dcs).digest("hex");
  return new URLSearchParams({ ...fields, hash }).toString();
}

const user = JSON.stringify({ id: 777001, first_name: "Денис", last_name: "Т", username: "denis" });
const base = { auth_date: String(NOW - 60), query_id: "AAE1", user, signature: "sig-xyz" };

describe("verifyInitData", () => {
  it("принимает правильную подпись и отдаёт пользователя", () => {
    const r = verifyInitData(sign(base), BOT, { now: NOW, maxAgeSec: 3600 });
    expect(r).toEqual({ ok: true, user: { id: 777001, firstName: "Денис", lastName: "Т", username: "denis" }, authDate: NOW - 60 });
  });

  it("подделанное поле (другой user) → bad_hash", () => {
    const raw = sign(base).replace(encodeURIComponent('"id":777001'), encodeURIComponent('"id":1'));
    expect(verifyInitData(raw, BOT, { now: NOW, maxAgeSec: 3600 })).toEqual({ ok: false, reason: "bad_hash" });
  });

  it("подпись чужим токеном → bad_hash", () => {
    expect(verifyInitData(sign(base, "999:other"), BOT, { now: NOW, maxAgeSec: 3600 })).toEqual({ ok: false, reason: "bad_hash" });
  });

  it("просрочено → expired; из будущего больше чем на минуту → expired", () => {
    const old = sign({ ...base, auth_date: String(NOW - 3601) });
    expect(verifyInitData(old, BOT, { now: NOW, maxAgeSec: 3600 })).toEqual({ ok: false, reason: "expired" });
    const future = sign({ ...base, auth_date: String(NOW + 120) });
    expect(verifyInitData(future, BOT, { now: NOW, maxAgeSec: 3600 })).toEqual({ ok: false, reason: "expired" });
  });

  it("без hash, кривой hash, пусто → malformed (и никаких исключений)", () => {
    const noHash = new URLSearchParams(base).toString();
    expect(verifyInitData(noHash, BOT, { now: NOW, maxAgeSec: 3600 })).toEqual({ ok: false, reason: "malformed" });
    expect(verifyInitData(noHash + "&hash=abc", BOT, { now: NOW, maxAgeSec: 3600 })).toEqual({ ok: false, reason: "malformed" });
    expect(verifyInitData("", BOT, { now: NOW, maxAgeSec: 3600 })).toEqual({ ok: false, reason: "malformed" });
    expect(verifyInitData(null, BOT, { now: NOW, maxAgeSec: 3600 })).toEqual({ ok: false, reason: "malformed" });
  });

  it("повторяющийся ключ → malformed", () => {
    const raw = sign(base) + "&auth_date=" + (NOW - 10);
    expect(verifyInitData(raw, BOT, { now: NOW, maxAgeSec: 3600 })).toEqual({ ok: false, reason: "malformed" });
  });

  it("подпись верна, но user без id → malformed", () => {
    const raw = sign({ ...base, user: JSON.stringify({ first_name: "X" }) });
    expect(verifyInitData(raw, BOT, { now: NOW, maxAgeSec: 3600 })).toEqual({ ok: false, reason: "malformed" });
  });

  it("слишком длинная строка → malformed", () => {
    expect(verifyInitData("a=" + "x".repeat(5000), BOT, { now: NOW, maxAgeSec: 3600 })).toEqual({ ok: false, reason: "malformed" });
  });
});

describe("tgDisplayName", () => {
  it("имя + фамилия, обрезка до 80, слишком короткое → «Клиент Telegram»", () => {
    expect(tgDisplayName({ id: 1, firstName: " Ана ", lastName: "Попа" })).toBe("Ана Попа");
    expect(tgDisplayName({ id: 1, firstName: "Я" })).toBe("Клиент Telegram");
    expect(tgDisplayName({ id: 1, firstName: "🚲🚲" })).toBe("Клиент Telegram");
    expect(tgDisplayName({ id: 1, firstName: "Ж".repeat(100) })).toHaveLength(80);
  });
});
