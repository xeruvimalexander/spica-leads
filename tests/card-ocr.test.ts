import { describe, expect, it, vi } from "vitest";
import { countPdfPages, detectFileKind, imageSize } from "@/lib/files";
import { extractCard } from "@/lib/card-ocr";

const bytes = (...xs: number[]) => new Uint8Array([...xs, ...new Array(16).fill(0)]);
const ascii = (s: string) => new TextEncoder().encode(s);

describe("detectFileKind — по сигнатуре байтов, не по имени", () => {
  it("jpeg / png / webp / pdf", () => {
    expect(detectFileKind(bytes(0xff, 0xd8, 0xff, 0xe0))).toEqual({ ext: "jpg", mime: "image/jpeg" });
    expect(detectFileKind(bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a))).toEqual({ ext: "png", mime: "image/png" });
    expect(detectFileKind(ascii("RIFF\x00\x00\x00\x00WEBPVP8 "))).toEqual({ ext: "webp", mime: "image/webp" });
    expect(detectFileKind(ascii("%PDF-1.7\n..."))).toEqual({ ext: "pdf", mime: "application/pdf" });
  });
  it("svg, html, пусто — нет", () => {
    expect(detectFileKind(ascii("<svg xmlns='http://www.w3.org/2000/svg'>"))).toBeNull();
    expect(detectFileKind(ascii("<!DOCTYPE html>"))).toBeNull();
    expect(detectFileKind(new Uint8Array())).toBeNull();
  });
  it("countPdfPages считает /Type /Page, но не /Pages", () => {
    expect(countPdfPages(ascii("%PDF << /Type /Pages >> << /Type /Page >> << /Type/Page >>"))).toBe(2);
  });
});

describe("imageSize — ширина и высота из заголовка файла", () => {
  it("PNG (IHDR)", () => {
    const png = new Uint8Array(33);
    png.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]);
    png.set([0, 0, 0x01, 0xf4, 0, 0, 0x01, 0x77], 16); // 500 x 375
    expect(imageSize(png)).toEqual({ width: 500, height: 375 });
  });
  it("JPEG (SOF0 после APP0)", () => {
    const jpg = new Uint8Array([
      0xff, 0xd8, 0xff, 0xe0, 0x00, 0x04, 0x00, 0x00, // APP0 длиной 4
      0xff, 0xc0, 0x00, 0x11, 0x08, 0x01, 0x80, 0x02, 0x00, // SOF0: h=384, w=512
      0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
    ]);
    expect(imageSize(jpg)).toEqual({ width: 512, height: 384 });
  });
  it("WEBP VP8X", () => {
    const w = new Uint8Array(30);
    w.set(ascii("RIFF"), 0);
    w.set(ascii("WEBPVP8X"), 8);
    w.set([0xff, 0x01, 0x00], 24); // width-1 = 511
    w.set([0x7f, 0x01, 0x00], 27); // height-1 = 383
    expect(imageSize(w)).toEqual({ width: 512, height: 384 });
  });
  it("мусор → null", () => {
    expect(imageSize(bytes(0xff, 0xd8, 0xff))).toBeNull();
    expect(imageSize(ascii("hello"))).toBeNull();
  });
});

const jpg = { ext: "jpg", mime: "image/jpeg" } as const;
const card = {
  is_business_card: true,
  name: "  Ion Popescu ",
  phone: "+373 69 123 456",
  company: "VeloMax SRL",
  position: "Директор",
  email: "ion@velomax.md",
};
const gemini = (obj: unknown, extra: Record<string, unknown> = {}) =>
  new Response(JSON.stringify({ candidates: [{ finishReason: "STOP", content: { parts: [{ text: JSON.stringify(obj) }] } }], ...extra }), { status: 200 });
const opts = (f: typeof fetch) => ({ apiKey: "k-test", model: "gemini-x", fetch: f });

describe("extractCard (Gemini Flash, JSON-ответ по схеме)", () => {
  it("визитка → поля (обрезанные); ключ в заголовке, файл inline, JSON-схема в запросе", async () => {
    const f = vi.fn(async () => gemini(card));
    const r = await extractCard(bytes(0xff, 0xd8, 0xff), jpg, opts(f));
    expect(r).toEqual({
      kind: "card",
      fields: { name: "Ion Popescu", phone: "+373 69 123 456", company: "VeloMax SRL", position: "Директор", email: "ion@velomax.md" },
    });
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://generativelanguage.googleapis.com/v1beta/models/gemini-x:generateContent");
    expect((init.headers as Record<string, string>)["x-goog-api-key"]).toBe("k-test");
    const body = JSON.parse(String(init.body));
    expect(body.generationConfig.responseMimeType).toBe("application/json");
    expect(body.generationConfig.temperature).toBe(0);
    expect(JSON.stringify(body)).toContain('"mime_type":"image/jpeg"');
  });

  it("PDF уходит как application/pdf", async () => {
    const f = vi.fn(async () => gemini(card));
    await extractCard(ascii("%PDF-1.4"), { ext: "pdf", mime: "application/pdf" }, opts(f));
    expect(String((f.mock.calls[0] as unknown as [string, RequestInit])[1].body)).toContain('"mime_type":"application/pdf"');
  });

  it("не визитка → not_card", async () => {
    expect(await extractCard(bytes(0xff), jpg, opts(vi.fn(async () => gemini({ ...card, is_business_card: false }))))).toEqual({ kind: "not_card" });
  });

  it("блокировка, SAFETY, кривой JSON, не та схема, HTTP-ошибка, исключение → error (без выброса)", async () => {
    const cases: (() => Promise<Response>)[] = [
      async () => new Response(JSON.stringify({ promptFeedback: { blockReason: "SAFETY" } }), { status: 200 }),
      async () => new Response(JSON.stringify({ candidates: [{ finishReason: "SAFETY", content: { parts: [{ text: "{}" }] } }] }), { status: 200 }),
      async () => new Response(JSON.stringify({ candidates: [{ finishReason: "STOP", content: { parts: [{ text: "не json" }] } }] }), { status: 200 }),
      async () => gemini({ name: 1 }),
      async () => new Response("{}", { status: 429 }),
      async () => {
        throw new Error("net");
      },
    ];
    for (const c of cases) expect(await extractCard(bytes(0xff), jpg, opts(vi.fn(c)))).toEqual({ kind: "error" });
  });

  it("плохое имя модели в env → error без запроса", async () => {
    const f = vi.fn();
    expect(await extractCard(bytes(0xff), jpg, { apiKey: "k", model: "../x?y", fetch: f })).toEqual({ kind: "error" });
    expect(f).not.toHaveBeenCalled();
  });

  it("очень длинные значения режутся до 200", async () => {
    const r = await extractCard(bytes(0xff), jpg, opts(vi.fn(async () => gemini({ ...card, company: "x".repeat(500) }))));
    expect(r.kind === "card" && r.fields.company.length).toBe(200);
  });
});
