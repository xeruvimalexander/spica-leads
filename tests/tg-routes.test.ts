import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/telegram-webapp", async (orig) => ({
  ...(await orig<typeof import("@/lib/telegram-webapp")>()),
  verifyRequest: vi.fn(),
}));
vi.mock("@/lib/telegram", () => ({
  sendTelegramMessage: vi.fn(async () => true),
  buildLeadMessage: vi.fn(() => "msg"),
  buildFloodMessage: vi.fn(() => "flood"),
}));
vi.mock("@/lib/leads-repo", async (orig) => ({
  ...(await orig<typeof import("@/lib/leads-repo")>()),
  countRecentLeads: vi.fn(async () => 0),
}));
vi.mock("@/lib/paint", async (orig) => ({ ...(await orig<typeof import("@/lib/paint")>()), paintBike: vi.fn() }));

const rpc = vi.fn();
const upload = vi.fn(async () => ({ error: null }));
const createSignedUrl = vi.fn(async () => ({ data: { signedUrl: "https://x.supabase.co/signed" }, error: null }));
const updateEq = vi.fn(async () => ({ error: null }));
const update = vi.fn(() => ({ eq: updateEq }));
vi.mock("@/lib/supabase/admin", () => ({
  createSupabaseAdminClient: () => ({
    rpc,
    from: () => ({ update }),
    storage: { from: () => ({ upload, createSignedUrl }) },
  }),
}));

import { POST as leadPOST } from "@/app/api/tg/lead/route";
import { POST as paintPOST } from "@/app/api/tg/paint/route";
import { sendTelegramMessage } from "@/lib/telegram";
import { verifyRequest } from "@/lib/telegram-webapp";
import { paintBike } from "@/lib/paint";

const TG_USER = { id: 777001, firstName: "Денис" };
// JPEG с SOF0: h=384, w=512 (и вариант 1024x768 — больше лимита 512)
const sof = (h: number, w: number) => new Uint8Array([0xff, 0xd8, 0xff, 0xc0, 0x00, 0x11, 0x08, h >> 8, h & 255, w >> 8, w & 255, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
const jpeg = sof(384, 512);

function leadReq(body: unknown) {
  return new Request("https://spica.example/api/tg/lead", {
    method: "POST",
    headers: { "content-type": "application/json", "x-telegram-init-data": "signed" },
    body: JSON.stringify(body),
  });
}
function paintReq(color: string, file: Uint8Array = jpeg, orientation = "landscape") {
  const fd = new FormData();
  fd.set("color", color);
  fd.set("orientation", orientation);
  fd.set("photo", new File([file.buffer as ArrayBuffer], "a.jpg", { type: "image/jpeg" }));
  return new Request("https://spica.example/api/tg/paint", { method: "POST", headers: { "x-telegram-init-data": "signed" }, body: fd });
}

beforeEach(() => {
  vi.mocked(verifyRequest).mockReturnValue({ ok: true, user: TG_USER, authDate: 1 });
  process.env.CF_ACCOUNT_ID = "0123456789abcdef0123456789abcdef";
  process.env.CF_AI_TOKEN = "cf-test";
});
afterEach(() => vi.clearAllMocks());

describe("POST /api/tg/lead", () => {
  it("без проверенного initData — 401, ничего не пишет", async () => {
    vi.mocked(verifyRequest).mockReturnValue({ ok: false, reason: "bad_hash" });
    const res = await leadPOST(leadReq({ service: "chain", phone: "+37369123456" }));
    expect(res.status).toBe(401);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("имя и id берутся из Telegram, источник telegram → 201 и уведомление", async () => {
    rpc.mockResolvedValue({ data: { ok: true, id: "11111111-2222-3333-4444-555555555555", created_at: "2026-12-15T10:00:00Z" }, error: null });
    const res = await leadPOST(leadReq({ service: "chain", phone: "+373 69 123 456", comment: "скрипит", name: "ПОДМЕНА", tg: 1 }));
    expect(res.status).toBe(201);
    expect(rpc).toHaveBeenCalledWith("insert_tg_lead", {
      p_tg: 777001,
      p_name: "Денис",
      p_phone: "+37369123456",
      p_comment: "Услуга: Заменить цепь. скрипит",
      p_limit: 3,
    });
    expect(sendTelegramMessage).toHaveBeenCalled();
  });

  it("неизвестная услуга или плохой телефон — 400", async () => {
    expect((await leadPOST(leadReq({ service: "hack", phone: "+37369123456" }))).status).toBe(400);
    expect((await leadPOST(leadReq({ service: "chain", phone: "12" }))).status).toBe(400);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("лимит в БД — 429", async () => {
    rpc.mockResolvedValue({ data: { ok: false, reason: "limit" }, error: null });
    expect((await leadPOST(leadReq({ service: "chain", phone: "+37369123456" }))).status).toBe(429);
  });
});

describe("POST /api/tg/paint", () => {
  it("без initData — 401", async () => {
    vi.mocked(verifyRequest).mockReturnValue({ ok: false, reason: "expired" });
    expect((await paintPOST(paintReq("red"))).status).toBe(401);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("цвет вне списка или не картинка — 400 без резерва лимита", async () => {
    expect((await paintPOST(paintReq("pink"))).status).toBe(400);
    expect((await paintPOST(paintReq("red", new TextEncoder().encode("<svg></svg>")))).status).toBe(400);
    expect((await paintPOST(paintReq("red", sof(768, 1024)))).status).toBe(400);
    expect((await paintPOST(paintReq("red", jpeg, "huge"))).status).toBe(400);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("лимит исчерпан — 429 с понятным текстом, Gemini не вызывается", async () => {
    rpc.mockResolvedValue({ data: { ok: false, reason: "user_limit", used: 5 }, error: null });
    const res = await paintPOST(paintReq("red"));
    expect(res.status).toBe(429);
    expect((await res.json()).message).toBe("Лимит: 5 покрасок в день. Новые покраски будут доступны завтра.");
    expect(paintBike).not.toHaveBeenCalled();
  });

  it("успех: резерв → Gemini → два файла → статус done → ссылка", async () => {
    const ID = "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee";
    rpc.mockResolvedValue({ data: { ok: true, id: ID, used: 2 }, error: null });
    vi.mocked(paintBike).mockResolvedValue({ ok: true, bytes: new Uint8Array([0x89, 0x50]), mime: "image/png" });
    const res = await paintPOST(paintReq("blue"));
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ url: "https://x.supabase.co/signed", used: 2, limit: 5 });
    expect(rpc).toHaveBeenCalledWith("reserve_generation", { p_tg: 777001, p_color: "blue", p_user_limit: 5, p_global_limit: 20 });
    expect(upload).toHaveBeenCalledWith(`${ID}/source.jpg`, expect.anything(), expect.objectContaining({ contentType: "image/jpeg" }));
    expect(upload).toHaveBeenCalledWith(`${ID}/result.png`, expect.anything(), expect.objectContaining({ contentType: "image/png" }));
    expect(update).toHaveBeenLastCalledWith({ status: "done", source_path: `${ID}/source.jpg`, result_path: `${ID}/result.png` });
  });

  it("Gemini не справился — попытка помечается failed (и засчитывается), 502", async () => {
    rpc.mockResolvedValue({ data: { ok: true, id: "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee", used: 1 }, error: null });
    vi.mocked(paintBike).mockResolvedValue({ ok: false, reason: "provider_error" });
    expect((await paintPOST(paintReq("red"))).status).toBe(502);
    expect(update).toHaveBeenLastCalledWith(expect.objectContaining({ status: "failed" }));
  });
});
