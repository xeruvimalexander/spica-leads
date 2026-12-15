import { describe, expect, it, vi } from "vitest";
import { countPdfPages, detectFileKind } from "@/lib/files";
import { extractCard, type CardClient } from "@/lib/card-ocr";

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

function fakeClient(result: unknown): CardClient & { calls: unknown[] } {
  const calls: unknown[] = [];
  return {
    calls,
    beta: { messages: { parse: vi.fn(async (p: unknown) => (calls.push(p), result)) } },
  } as unknown as CardClient & { calls: unknown[] };
}

const jpg = { ext: "jpg", mime: "image/jpeg" } as const;
const card = {
  is_business_card: true,
  name: "  Ion Popescu ",
  phone: "+373 69 123 456",
  company: "VeloMax SRL",
  position: "Директор",
  email: "ion@velomax.md",
};

describe("extractCard", () => {
  it("визитка → поля (обрезанные), картинка уходит image-блоком", async () => {
    const client = fakeClient({ stop_reason: "end_turn", parsed_output: card });
    const r = await extractCard(bytes(0xff, 0xd8, 0xff), jpg, client);
    expect(r).toEqual({
      kind: "card",
      fields: { name: "Ion Popescu", phone: "+373 69 123 456", company: "VeloMax SRL", position: "Директор", email: "ion@velomax.md" },
    });
    const sent = JSON.stringify(client.calls[0]);
    expect(sent).toContain('"type":"image"');
    expect(sent).toContain('"media_type":"image/jpeg"');
  });

  it("PDF уходит document-блоком", async () => {
    const client = fakeClient({ stop_reason: "end_turn", parsed_output: card });
    await extractCard(ascii("%PDF-1.4"), { ext: "pdf", mime: "application/pdf" }, client);
    expect(JSON.stringify(client.calls[0])).toContain('"type":"document"');
  });

  it("не визитка → not_card", async () => {
    const client = fakeClient({ stop_reason: "end_turn", parsed_output: { ...card, is_business_card: false } });
    expect(await extractCard(bytes(0xff, 0xd8, 0xff), jpg, client)).toEqual({ kind: "not_card" });
  });

  it("отказ модели, пустой разбор, исключение API → error (без выброса)", async () => {
    expect(await extractCard(bytes(0xff), jpg, fakeClient({ stop_reason: "refusal", parsed_output: null }))).toEqual({ kind: "error" });
    expect(await extractCard(bytes(0xff), jpg, fakeClient({ stop_reason: "end_turn", parsed_output: null }))).toEqual({ kind: "error" });
    const boom = { beta: { messages: { parse: vi.fn(async () => { throw new Error("529"); }) } } } as unknown as CardClient;
    expect(await extractCard(bytes(0xff), jpg, boom)).toEqual({ kind: "error" });
  });

  it("очень длинные значения от модели режутся до 200", async () => {
    const client = fakeClient({ stop_reason: "end_turn", parsed_output: { ...card, company: "x".repeat(500) } });
    const r = await extractCard(bytes(0xff), jpg, client);
    expect(r.kind === "card" && r.fields.company.length).toBe(200);
  });
});
