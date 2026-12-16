"use client";

import Script from "next/script";
import { useCallback, useEffect, useState } from "react";
import { photoOrientation, shrinkImage } from "@/lib/client-image";
import { PAINT_COLORS, type PaintColor } from "@/lib/paint-colors";
import { SERVICES, type ServiceId } from "@/lib/services";

type TgWebApp = {
  initData: string;
  platform: string;
  colorScheme?: "light" | "dark";
  ready(): void;
  expand(): void;
  requestFullscreen?: () => void;
  isVersionAtLeast?: (v: string) => boolean;
  HapticFeedback?: { notificationOccurred(t: "success" | "error"): void };
};
declare global {
  interface Window {
    Telegram?: { WebApp?: TgWebApp };
  }
}

const SWATCH: Record<PaintColor, string> = {
  red: "#c8312a",
  blue: "#1f5fbf",
  green: "#2f8a47",
  yellow: "#f2c230",
  orange: "#ea7a1c",
  black: "#1d1f22",
  white: "#f5f5f2",
  purple: "#7a3fb0",
};

type Phase = "loading" | "outside" | "ready" | "error";

export function MiniApp() {
  const [phase, setPhase] = useState<Phase>("loading");
  const [initData, setInitData] = useState("");
  const [firstName, setFirstName] = useState("");
  const [tab, setTab] = useState<"services" | "paint">("services");

  const start = useCallback(async () => {
    const wa = window.Telegram?.WebApp;
    // Обычный браузер: initData пустой — никаких запросов к данным.
    if (!wa || !wa.initData) {
      setPhase("outside");
      return;
    }
    wa.ready();
    wa.expand();
    if (/^(ios|android)$/.test(wa.platform) && wa.isVersionAtLeast?.("8.0")) {
      try {
        wa.requestFullscreen?.();
      } catch {}
    }
    setInitData(wa.initData);
    const res = await fetch("/api/tg/me", { method: "POST", headers: { "X-Telegram-Init-Data": wa.initData } }).catch(() => null);
    if (!res || !res.ok) {
      setPhase("error");
      return;
    }
    setFirstName(((await res.json()) as { firstName: string }).firstName);
    setPhase("ready");
  }, []);

  // Если скрипт уже был загружен (переход внутри приложения) — стартуем сразу.
  useEffect(() => {
    if (window.Telegram?.WebApp) void start();
  }, [start]);

  return (
    <div
      className="min-h-dvh bg-paper"
      style={{
        paddingTop: "calc(var(--tg-safe-area-inset-top, 0px) + var(--tg-content-safe-area-inset-top, 0px))",
        paddingBottom: "var(--tg-safe-area-inset-bottom, 0px)",
      }}
    >
      <Script src="https://telegram.org/js/telegram-web-app.js" strategy="afterInteractive" onReady={() => void start()} />
      <main className="mx-auto max-w-md px-4 pt-4 pb-10">
        <p className="font-display text-sm font-bold tracking-wide text-frame">СПИЦА · веломастерская</p>

        {phase === "loading" && <p className="mt-8 text-muted">Загрузка…</p>}

        {phase === "outside" && (
          <section className="mt-8 rounded-xl bg-white p-6 ring-1 ring-line">
            <h1 className="font-display text-xl font-bold text-ink">Откройте приложение в Telegram</h1>
            <p className="mt-2 text-ink/80">
              Это мини-приложение работает только внутри Telegram. Найдите бота{" "}
              <a href="https://t.me/secterrrrrrrrr_bot" className="font-semibold text-frame underline underline-offset-4">
                @secterrrrrrrrr_bot
              </a>{" "}
              и нажмите кнопку «Спица» в меню.
            </p>
          </section>
        )}

        {phase === "error" && (
          <section role="alert" className="mt-8 rounded-xl bg-signal/10 p-6 text-signal">
            Не удалось подтвердить вход через Telegram. Закройте и откройте приложение заново.
          </section>
        )}

        {phase === "ready" && (
          <>
            <h1 className="mt-3 font-display text-2xl font-bold text-ink">Здравствуйте, {firstName}!</h1>
            <p className="mt-1 text-sm text-muted">Запишитесь на ремонт или примерьте новый цвет рамы.</p>

            <div role="tablist" aria-label="Разделы" className="mt-5 grid grid-cols-2 rounded-lg bg-white p-1 ring-1 ring-line">
              {(
                [
                  ["services", "Услуги"],
                  ["paint", "Покрасить"],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  role="tab"
                  aria-selected={tab === id}
                  onClick={() => setTab(id)}
                  className={`rounded-md py-2 text-sm font-semibold ${tab === id ? "bg-frame text-white" : "text-ink"}`}
                >
                  {label}
                </button>
              ))}
            </div>

            {tab === "services" ? <Services initData={initData} /> : <Paint initData={initData} />}
          </>
        )}
      </main>
    </div>
  );
}

function Services({ initData }: { initData: string }) {
  const [service, setService] = useState<ServiceId | null>(null);
  const [phone, setPhone] = useState("");
  const [comment, setComment] = useState("");
  const [state, setState] = useState<{ kind: "idle" | "sending" | "done" | "error"; text?: string }>({ kind: "idle" });

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!service) return;
    setState({ kind: "sending" });
    const res = await fetch("/api/tg/lead", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Telegram-Init-Data": initData },
      body: JSON.stringify({ service, phone, comment }),
    }).catch(() => null);
    if (res?.status === 201) {
      window.Telegram?.WebApp?.HapticFeedback?.notificationOccurred("success");
      setState({ kind: "done" });
      return;
    }
    const body = (await res?.json().catch(() => null)) as { message?: string; errors?: Record<string, string> } | null;
    const text = body?.message ?? Object.values(body?.errors ?? {})[0] ?? "Не удалось отправить. Попробуйте ещё раз.";
    setState({ kind: "error", text });
  }

  if (state.kind === "done") {
    return (
      <section role="status" className="mt-6 rounded-xl bg-ok/10 p-5 text-ok">
        <h2 className="font-display text-lg font-bold">Заявка принята!</h2>
        <p className="mt-1 text-ink/80">Мастер перезвонит вам в рабочее время. Спасибо!</p>
        <button
          onClick={() => {
            setService(null);
            setComment("");
            setState({ kind: "idle" });
          }}
          className="mt-3 text-sm font-semibold text-frame underline underline-offset-4"
        >
          Записаться ещё
        </button>
      </section>
    );
  }

  return (
    <section className="mt-5">
      <h2 className="sr-only">Каталог услуг</h2>
      <ul className="grid gap-2">
        {SERVICES.map((s) => (
          <li key={s.id}>
            <button
              type="button"
              onClick={() => setService(s.id)}
              aria-pressed={service === s.id}
              className={`flex w-full items-baseline justify-between gap-3 rounded-lg px-4 py-3 text-left ring-1 ${
                service === s.id ? "bg-frame/10 ring-frame" : "bg-white ring-line"
              }`}
            >
              <span className="font-medium text-ink">{s.work}</span>
              <span className="whitespace-nowrap text-sm text-muted">{s.price}</span>
            </button>
          </li>
        ))}
      </ul>

      {service && (
        <form onSubmit={submit} className="mt-4 grid gap-3 rounded-xl bg-white p-4 ring-1 ring-line">
          <label className="text-sm font-medium text-ink">
            Телефон для связи
            <input
              type="tel"
              required
              autoComplete="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="+373 69 123 456"
              className="mt-1 w-full rounded-md border border-line px-3 py-2"
            />
          </label>
          <label className="text-sm font-medium text-ink">
            Комментарий (необязательно)
            <textarea value={comment} onChange={(e) => setComment(e.target.value)} maxLength={500} rows={2} className="mt-1 w-full rounded-md border border-line px-3 py-2" />
          </label>
          {state.kind === "error" && (
            <p role="alert" className="text-sm font-medium text-signal">
              {state.text}
            </p>
          )}
          <button type="submit" disabled={state.kind === "sending"} className="rounded-md bg-frame py-2.5 font-semibold text-white disabled:opacity-60">
            {state.kind === "sending" ? "Отправляю…" : "Записаться"}
          </button>
        </form>
      )}
    </section>
  );
}

type Gen = { id: string; created_at: string; color: string; url: string | null; sourceUrl: string | null };

function Paint({ initData }: { initData: string }) {
  const [color, setColor] = useState<PaintColor>("red");
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: "error" | "info"; text: string } | null>(null);
  const [history, setHistory] = useState<Gen[]>([]);
  const [usage, setUsage] = useState<{ used: number; limit: number } | null>(null);

  const loadHistory = useCallback(async () => {
    const res = await fetch("/api/tg/generations", { method: "POST", headers: { "X-Telegram-Init-Data": initData } }).catch(() => null);
    if (!res?.ok) return;
    const body = (await res.json()) as { items: Gen[]; used: number; limit: number };
    setHistory(body.items);
    setUsage({ used: body.used, limit: body.limit });
  }, [initData]);

  useEffect(() => {
    void loadHistory();
  }, [loadHistory]);

  useEffect(() => {
    if (!file) return;
    const u = URL.createObjectURL(file);
    setPreview(u);
    return () => URL.revokeObjectURL(u);
  }, [file]);

  async function paint() {
    if (!file) return;
    setBusy(true);
    setMessage(null);
    // FLUX.2 klein принимает фото меньше 512×512 — ужимаем в браузере.
    const small = await shrinkImage(file, 511, 0.9);
    const fd = new FormData();
    fd.set("color", color);
    fd.set("orientation", await photoOrientation(small));
    fd.set("photo", small);
    const res = await fetch("/api/tg/paint", { method: "POST", headers: { "X-Telegram-Init-Data": initData }, body: fd }).catch(() => null);
    const body = (await res?.json().catch(() => null)) as { message?: string } | null;
    setBusy(false);
    if (res?.ok) {
      window.Telegram?.WebApp?.HapticFeedback?.notificationOccurred("success");
      await loadHistory();
      return;
    }
    window.Telegram?.WebApp?.HapticFeedback?.notificationOccurred("error");
    setMessage({ tone: res?.status === 429 ? "info" : "error", text: body?.message ?? "Не получилось. Попробуйте ещё раз." });
  }

  const left = usage ? Math.max(0, usage.limit - usage.used) : null;

  return (
    <section className="mt-5">
      <h2 className="font-display text-lg font-bold text-ink">Примерьте новый цвет</h2>
      <p className="mt-1 text-sm text-muted">
        Сфотографируйте велосипед сбоку — нейросеть перекрасит раму.{" "}
        {left !== null && (
          <strong className="font-semibold text-ink">
            Осталось сегодня: {left} из {usage!.limit}
          </strong>
        )}
      </p>

      <label className="mt-4 block rounded-xl border-2 border-dashed border-line bg-white p-4 text-center text-sm text-muted">
        {preview ? (
          // eslint-disable-next-line @next/next/no-img-element -- локальное превью (blob:)
          <img src={preview} alt="Ваше фото" className="mx-auto max-h-56 rounded-md" />
        ) : (
          "Нажмите, чтобы выбрать фото велосипеда"
        )}
        <input type="file" accept="image/*" className="sr-only" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
      </label>

      <fieldset className="mt-4">
        <legend className="text-sm font-medium text-ink">Цвет рамы</legend>
        <div className="mt-2 grid grid-cols-4 gap-2">
          {(Object.keys(PAINT_COLORS) as PaintColor[]).map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => setColor(c)}
              aria-pressed={color === c}
              className={`flex flex-col items-center gap-1 rounded-lg bg-white py-2 text-xs ring-1 ${color === c ? "ring-2 ring-frame" : "ring-line"}`}
            >
              <span className="h-6 w-6 rounded-full ring-1 ring-black/15" style={{ background: SWATCH[c] }} />
              {PAINT_COLORS[c]}
            </button>
          ))}
        </div>
      </fieldset>

      {left === 0 && !message && (
        <p role="status" className="mt-4 rounded-md bg-amber/15 px-3 py-2 text-sm font-medium text-ink">
          Вы сделали {usage!.limit} покрасок сегодня — это дневной лимит. Новые покраски будут доступны завтра, а готовые
          результаты ниже.
        </p>
      )}

      {message && (
        <p role="alert" className={`mt-4 rounded-md px-3 py-2 text-sm font-medium ${message.tone === "info" ? "bg-amber/15 text-ink" : "bg-signal/10 text-signal"}`}>
          {message.text}
        </p>
      )}

      <button
        type="button"
        onClick={paint}
        disabled={!file || busy || left === 0}
        className="mt-4 w-full rounded-md bg-frame py-3 font-semibold text-white disabled:opacity-50"
      >
        {busy ? "Крашу… (до 30 секунд)" : left === 0 ? "Лимит на сегодня исчерпан" : "Покрасить"}
      </button>

      <h3 className="mt-8 font-semibold text-ink">Мои покраски</h3>
      {history.length === 0 ? (
        <p className="mt-2 text-sm text-muted">Пока пусто — результаты появятся здесь.</p>
      ) : (
        <ul className="mt-3 grid grid-cols-2 gap-3">
          {history.map((g) => (
            <li key={g.id} className="overflow-hidden rounded-lg bg-white ring-1 ring-line">
              {g.url && (
                <a href={g.url} target="_blank" rel="noopener noreferrer">
                  {/* eslint-disable-next-line @next/next/no-img-element -- подписанная ссылка */}
                  <img src={g.url} alt={`Велосипед, ${PAINT_COLORS[g.color as PaintColor] ?? ""} цвет`} className="aspect-square w-full object-cover" />
                </a>
              )}
              <p className="px-2 py-1.5 text-xs text-muted">
                {PAINT_COLORS[g.color as PaintColor]} ·{" "}
                {new Date(g.created_at).toLocaleString("ru-RU", { timeZone: "Europe/Chisinau", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}
              </p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
