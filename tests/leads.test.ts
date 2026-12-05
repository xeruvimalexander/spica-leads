import { describe, expect, it } from "vitest";
import { isLeadStatus, isUuid, normalizePhone, parseStatusFilter, STATUS_LABELS, validateLead } from "@/lib/leads";

describe("parseStatusFilter", () => {
  it("возвращает статус из ?status= или null для «все»", () => {
    expect(parseStatusFilter("closed")).toBe("closed");
    expect(parseStatusFilter(undefined)).toBeNull();
    expect(parseStatusFilter("all")).toBeNull();
    expect(parseStatusFilter(["new", "closed"])).toBe("new");
    expect(parseStatusFilter("'; drop table")).toBeNull();
  });
});

describe("isUuid", () => {
  it("принимает только uuid", () => {
    expect(isUuid("0b6f8a3e-6a1f-4f0e-9a51-1d2b3c4d5e6f")).toBe(true);
    expect(isUuid("0b6f8a3e")).toBe(false);
    expect(isUuid(null)).toBe(false);
  });
});

const valid = { name: "Иван", phone: "+373 69 123 456", comment: "Скрипит цепь" };

describe("normalizePhone", () => {
  it("убирает пробелы, скобки, дефисы и точки, оставляя +", () => {
    expect(normalizePhone("+373 (69) 123-45-67")).toBe("+373691234567");
    expect(normalizePhone(" 069.123.456 ")).toBe("069123456");
  });

  it("убирает невидимые символы из контактов iPhone и неразрывные дефисы", () => {
    expect(normalizePhone("‪+373 69 123 456‬")).toBe("+37369123456");
    expect(normalizePhone("+373‑69‑123‑456")).toBe("+37369123456");
  });
});

describe("validateLead", () => {
  it("принимает корректную заявку и нормализует телефон", () => {
    const r = validateLead(valid);
    expect(r).toEqual({ ok: true, data: { name: "Иван", phone: "+37369123456", comment: "Скрипит цепь" } });
  });

  it("обрезает пробелы по краям имени и комментария", () => {
    const r = validateLead({ ...valid, name: "  Иван  ", comment: "  Скрипит цепь " });
    expect(r.ok && r.data.name).toBe("Иван");
    expect(r.ok && r.data.comment).toBe("Скрипит цепь");
  });

  it.each([
    ["пустое имя", { name: " " }, "name"],
    ["имя без букв", { name: "12" }, "name"],
    ["имя длиннее 80", { name: "А".repeat(81) }, "name"],
    ["телефон с буквами", { phone: "abc" }, "phone"],
    ["короткий телефон", { phone: "123" }, "phone"],
    ["телефон длиннее 15 цифр", { phone: "+1234567890123456" }, "phone"],
    ["пустой комментарий", { comment: "" }, "comment"],
    ["комментарий короче 3", { comment: "ok" }, "comment"],
    ["комментарий длиннее 1000", { comment: "я".repeat(1001) }, "comment"],
  ])("отклоняет: %s", (_title, patch, field) => {
    const r = validateLead({ ...valid, ...patch });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(Object.keys(r.errors)).toEqual([field]);
  });

  it("отклоняет не-объект и отсутствующие поля, называя все три поля", () => {
    const r = validateLead(null);
    expect(r.ok).toBe(false);
    const r2 = validateLead({});
    expect(r2.ok).toBe(false);
    if (!r2.ok) expect(Object.keys(r2.errors).sort()).toEqual(["comment", "name", "phone"]);
  });

  it("для пустых полей просит заполнить, а не говорит про длину", () => {
    const r = validateLead({ name: "  ", phone: "", comment: " " });
    expect(r.ok).toBe(false);
    if (!r.ok)
      expect(r.errors).toEqual({
        name: "Укажите имя",
        phone: "Укажите телефон",
        comment: "Опишите, что случилось с велосипедом",
      });
  });

  it("считает длину в символах, как Postgres char_length (эмодзи = 1 символ)", () => {
    expect(validateLead({ ...valid, comment: "👍👍" }).ok).toBe(false);
    expect(validateLead({ ...valid, comment: "👍👍👍" }).ok).toBe(true);
    expect(validateLead({ ...valid, name: "Я😀".repeat(40) }).ok).toBe(true);
  });

  it("принимает ровно граничные длины", () => {
    expect(validateLead({ ...valid, name: "Ян" }).ok).toBe(true);
    expect(validateLead({ ...valid, comment: "abc" }).ok).toBe(true);
    expect(validateLead({ ...valid, comment: "я".repeat(1000) }).ok).toBe(true);
    expect(validateLead({ ...valid, phone: "1234567" }).ok).toBe(true);
  });
});

describe("статусы", () => {
  it("три статуса с русскими подписями", () => {
    expect(STATUS_LABELS).toEqual({ new: "Новая", in_progress: "В работе", closed: "Закрыта" });
  });
  it("isLeadStatus различает допустимые значения", () => {
    expect(isLeadStatus("in_progress")).toBe(true);
    expect(isLeadStatus("deleted")).toBe(false);
    expect(isLeadStatus(undefined)).toBe(false);
  });
});
