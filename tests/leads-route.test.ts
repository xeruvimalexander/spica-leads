import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/leads-repo", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/leads-repo")>();
  return { ...actual, countRecentLeads: vi.fn(), insertLead: vi.fn() };
});
vi.mock("@/lib/telegram", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/telegram")>();
  return { ...actual, sendTelegramMessage: vi.fn() };
});

import { POST } from "@/app/api/leads/route";
import { countRecentLeads, insertLead } from "@/lib/leads-repo";
import { sendTelegramMessage } from "@/lib/telegram";

const count = vi.mocked(countRecentLeads);
const insert = vi.mocked(insertLead);
const send = vi.mocked(sendTelegramMessage);

const validBody = { name: "Иван", phone: "+373 69 123 456", comment: "Скрипит цепь", website: "" };
const saved = {
  id: "0b6f8a3e-6a1f-4f0e-9a51-1d2b3c4d5e6f",
  name: "Иван",
  phone: "+37369123456",
  comment: "Скрипит цепь",
  created_at: "2026-12-05T12:30:00.123456+00:00",
};

function req(body: unknown, headers: Record<string, string> = {}) {
  return new Request("https://spica.example/api/leads", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      host: "spica.example",
      origin: "https://spica.example",
      "x-real-ip": "203.0.113.7",
      ...headers,
    },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

/** counts: [поIP, поТелефону, всего] */
function setCounts(ip: number, phone: number, total: number) {
  count.mockImplementation(async (filter) => {
    if (filter.ipHash) return ip;
    if (filter.phone) return phone;
    return total;
  });
}

beforeEach(() => {
  vi.stubEnv("RATE_LIMIT_SALT", "test-salt");
  vi.stubEnv("SITE_URL", "https://spica.example");
  vi.spyOn(console, "error").mockImplementation(() => {});
  setCounts(0, 0, 0);
  insert.mockResolvedValue(saved);
  send.mockResolvedValue(true);
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  count.mockReset();
  insert.mockReset();
  send.mockReset();
});

describe("POST /api/leads — отказ до валидации", () => {
  it("415, если тело не JSON по Content-Type", async () => {
    const res = await POST(req("name=x", { "content-type": "text/plain" }));
    expect(res.status).toBe(415);
  });

  it("403, если Origin с другого сайта", async () => {
    const res = await POST(req(validBody, { origin: "https://evil.example" }));
    expect(res.status).toBe(403);
    expect(insert).not.toHaveBeenCalled();
  });

  it("413, если тело больше 8 КБ", async () => {
    const res = await POST(req({ ...validBody, comment: "я".repeat(5000) }));
    expect(res.status).toBe(413);
  });

  it("400 на битый JSON", async () => {
    const res = await POST(req("{not json"));
    expect(res.status).toBe(400);
  });
});

describe("POST /api/leads — ловушка и валидация", () => {
  it("заполненная ловушка: делает вид, что всё ок, но ничего не сохраняет", async () => {
    const res = await POST(req({ ...validBody, website: "http://spam" }));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(insert).not.toHaveBeenCalled();
    expect(send).not.toHaveBeenCalled();
  });

  it("400 с ошибками по полям для некорректной заявки", async () => {
    const res = await POST(req({ ...validBody, phone: "abc" }));
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(Object.keys(json.errors)).toEqual(["phone"]);
    expect(insert).not.toHaveBeenCalled();
  });
});

describe("POST /api/leads — лимиты", () => {
  it("429, если с этого IP уже 5 заявок за 10 минут", async () => {
    setCounts(5, 0, 5);
    const res = await POST(req(validBody));
    expect(res.status).toBe(429);
    expect(insert).not.toHaveBeenCalled();
  });

  it("429, если с этого телефона уже 3 заявки за 10 минут", async () => {
    setCounts(0, 3, 3);
    const res = await POST(req(validBody));
    expect(res.status).toBe(429);
    expect(insert).not.toHaveBeenCalled();
  });

  it("проверяет лимит по нормализованному телефону и HMAC-хэшу IP", async () => {
    await POST(req(validBody));
    const filters = count.mock.calls.map(([f]) => f);
    expect(filters).toContainEqual({ phone: "+37369123456" });
    const ipFilter = filters.find((f) => f.ipHash);
    expect(ipFilter?.ipHash).toMatch(/^[0-9a-f]{64}$/);
    expect(ipFilter?.ipHash).not.toContain("203.0.113.7");
  });
});

describe("POST /api/leads — успех", () => {
  it("201: сохраняет нормализованную заявку и шлёт в Telegram время из БД", async () => {
    const res = await POST(req(validBody));
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({ ok: true });

    expect(insert).toHaveBeenCalledWith({
      name: "Иван",
      phone: "+37369123456",
      comment: "Скрипит цепь",
      ip_hash: expect.stringMatching(/^[0-9a-f]{64}$/),
    });
    const text = send.mock.calls[0][0];
    expect(text).toContain("05.12.2026, 14:30");
    expect(text).toContain("Иван");
    expect(text).toContain(`https://spica.example/admin/leads/${saved.id}`);
  });

  it("201, даже если Telegram не ответил — заявка уже сохранена", async () => {
    send.mockResolvedValue(false);
    const res = await POST(req(validBody));
    expect(res.status).toBe(201);
    expect(insert).toHaveBeenCalledOnce();
  });

  it("флуд: на 31-й заявке за окно — одно предупреждение вместо данных", async () => {
    setCounts(0, 0, 30);
    const res = await POST(req(validBody));
    expect(res.status).toBe(201);
    expect(insert).toHaveBeenCalledOnce();
    expect(send).toHaveBeenCalledOnce();
    expect(send.mock.calls[0][0]).toContain("флуд");
    expect(send.mock.calls[0][0]).not.toContain("Иван");
  });

  it("флуд: дальше заявки сохраняются молча", async () => {
    setCounts(0, 0, 31);
    const res = await POST(req(validBody));
    expect(res.status).toBe(201);
    expect(insert).toHaveBeenCalledOnce();
    expect(send).not.toHaveBeenCalled();
  });
});

describe("POST /api/leads — ошибки БД", () => {
  it("500 без деталей, если вставка упала; персональные данные не в логах", async () => {
    insert.mockRejectedValue(new Error('new row violates check constraint, Failing row contains (Иван, +37369123456)'));
    const res = await POST(req(validBody));
    expect(res.status).toBe(500);
    const text = await res.text();
    expect(text).not.toContain("Failing row");
    expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toContain("+37369123456");
    expect(send).not.toHaveBeenCalled();
  });
});
