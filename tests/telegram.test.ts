import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildFloodMessage, buildLeadMessage, escapeHtml, sendTelegramMessage } from "@/lib/telegram";

const lead = {
  id: "0b6f8a3e-6a1f-4f0e-9a51-1d2b3c4d5e6f",
  name: "Иван <b>",
  phone: "+37369123456",
  comment: 'Скрипит цепь & <script>alert("x")</script>',
  created_at: "2026-12-05T12:30:00+00:00",
};

describe("escapeHtml", () => {
  it("экранирует &, <, > и кавычки", () => {
    expect(escapeHtml('<b>&"</b>')).toBe("&lt;b&gt;&amp;&quot;&lt;/b&gt;");
  });
});

describe("buildLeadMessage", () => {
  it("содержит все данные заявки, экранированные, и время по Кишинёву", () => {
    const text = buildLeadMessage(lead);
    expect(text).toContain("Иван &lt;b&gt;");
    expect(text).toContain("+37369123456");
    expect(text).toContain("Скрипит цепь &amp; &lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;");
    expect(text).toContain("05.12.2026, 14:30");
    expect(text).toContain("Новая");
    expect(text).not.toContain("<script>");
  });

  it("добавляет ссылку на карточку только для https-адреса сайта", () => {
    expect(buildLeadMessage(lead, "https://spica.example")).toContain(
      `<a href="https://spica.example/admin/leads/${lead.id}">`,
    );
    expect(buildLeadMessage(lead)).not.toContain("<a ");
    expect(buildLeadMessage(lead, "javascript:alert(1)")).not.toContain("<a ");
    expect(buildLeadMessage(lead, "http://evil.example")).not.toContain("<a ");
  });

  it("убирает лишний слэш в конце адреса сайта", () => {
    expect(buildLeadMessage(lead, "https://spica.example/")).toContain(
      `href="https://spica.example/admin/leads/${lead.id}"`,
    );
  });
});

describe("buildFloodMessage", () => {
  it("предупреждает о флуде без персональных данных", () => {
    const text = buildFloodMessage();
    expect(text).toContain("флуд");
  });
});

describe("sendTelegramMessage", () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    vi.stubEnv("TELEGRAM_BOT_TOKEN", "123:SECRET");
    vi.stubEnv("TELEGRAM_CHAT_ID", "42");
    vi.stubGlobal("fetch", fetchMock);
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    fetchMock.mockReset();
  });

  it("шлёт sendMessage с HTML-разметкой и без превью ссылок", async () => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ ok: true }), { status: 200 }));
    await expect(sendTelegramMessage("привет")).resolves.toBe(true);

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://api.telegram.org/bot123:SECRET/sendMessage");
    expect(init.method).toBe("POST");
    expect(JSON.parse(init.body)).toEqual({
      chat_id: "42",
      text: "привет",
      parse_mode: "HTML",
      link_preview_options: { is_disabled: true },
    });
  });

  it("возвращает false, если Telegram ответил ошибкой, и не логирует токен", async () => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ ok: false }), { status: 400 }));
    await expect(sendTelegramMessage("x")).resolves.toBe(false);
    const logged = JSON.stringify(vi.mocked(console.error).mock.calls);
    expect(logged).not.toContain("SECRET");
    expect(logged).toContain("400");
  });

  it("возвращает false при сетевой ошибке/таймауте, не бросает", async () => {
    fetchMock.mockRejectedValue(new Error("fetch failed for https://api.telegram.org/bot123:SECRET/sendMessage"));
    await expect(sendTelegramMessage("x")).resolves.toBe(false);
    expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toContain("SECRET");
  });

  it("возвращает false без запроса, если бот не настроен", async () => {
    vi.stubEnv("TELEGRAM_BOT_TOKEN", "");
    await expect(sendTelegramMessage("x")).resolves.toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("buildLeadMessage — источник", () => {
  it("по умолчанию «Сайт», для Mini App — «Telegram»", () => {
    expect(buildLeadMessage(lead)).toContain("<b>Источник:</b> Сайт");
    expect(buildLeadMessage(lead, undefined, "telegram")).toContain("<b>Источник:</b> Telegram");
    expect(buildLeadMessage(lead)).toContain("<b>Этап:</b> Новая");
  });
});
