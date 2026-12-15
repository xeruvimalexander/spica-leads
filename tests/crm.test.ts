import { describe, expect, it } from "vitest";
import {
  STAGES,
  STAGE_LABELS,
  SOURCE_LABELS,
  isStage,
  validateContact,
  validateNotes,
} from "@/lib/crm";

describe("этапы воронки", () => {
  it("минимум 4 рабочих этапа + «Отказ», по порядку", () => {
    expect(STAGES).toEqual(["new", "contacted", "diagnosis", "in_repair", "paid", "rejected"]);
    expect(STAGE_LABELS.rejected).toBe("Отказ");
    expect(STAGE_LABELS.new).toBe("Новая");
  });

  it("isStage пропускает только известные этапы", () => {
    expect(isStage("paid")).toBe(true);
    expect(isStage("closed")).toBe(false);
    expect(isStage("__proto__")).toBe(false);
    expect(isStage(undefined)).toBe(false);
  });

  it("подписи источников", () => {
    expect(SOURCE_LABELS).toEqual({ site: "Сайт", manual: "Вручную", card: "Визитка", telegram: "Telegram" });
  });
});

describe("validateContact (ручной клиент и визитка)", () => {
  it("достаточно имени и телефона; пустые необязательные поля → null", () => {
    const r = validateContact({ name: " Ион ", phone: "+373 (69) 123-456", company: "", email: "  ", position: "", comment: "" });
    expect(r).toEqual({
      ok: true,
      data: { name: "Ион", phone: "+37369123456", company: null, email: null, position: null, comment: "" },
    });
  });

  it("без телефона — ошибка", () => {
    const r = validateContact({ name: "Ион", phone: "" });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.phone).toBe("Укажите телефон");
  });

  it("почта проверяется строго (нельзя протащить mailto-мусор)", () => {
    const bad = validateContact({ name: "Ион", phone: "+37369123456", email: 'a@b.c"><script>' });
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(bad.errors.email).toBe("Почта выглядит неправильно");
    const ok = validateContact({ name: "Ион", phone: "+37369123456", email: "ion@velo.md" });
    expect(ok.ok && ok.data.email).toBe("ion@velo.md");
  });

  it("длинные поля режутся ошибкой, а не молча", () => {
    const r = validateContact({ name: "Ион", phone: "+37369123456", company: "x".repeat(201) });
    expect(r.ok).toBe(false);
  });
});

describe("validateNotes", () => {
  it("обрезает пробелы и ограничивает 5000 символов", () => {
    expect(validateNotes("  звонил, перезвонить в пт  ")).toEqual({ ok: true, notes: "звонил, перезвонить в пт" });
    expect(validateNotes("x".repeat(5001)).ok).toBe(false);
    expect(validateNotes(42).ok).toBe(false);
  });
});
