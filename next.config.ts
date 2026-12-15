import type { NextConfig } from "next";

const isDev = process.env.NODE_ENV !== "production";

// Хост Supabase — для подписанных ссылок на приватные картинки (визитки, покраски). Только он, не весь https:.
const supabaseHost = (() => {
  try {
    return process.env.SUPABASE_URL ? new URL(process.env.SUPABASE_URL).origin : "";
  } catch {
    return "";
  }
})();

const cspBase = (extra: { script?: string; frameAncestors: string }) =>
  [
    "default-src 'self'",
    `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""}${extra.script ? ` ${extra.script}` : ""}`,
    "style-src 'self' 'unsafe-inline'",
    `img-src 'self' data: blob:${supabaseHost ? ` ${supabaseHost}` : ""}`,
    "font-src 'self'",
    `connect-src 'self'${isDev ? " ws:" : ""}`,
    `frame-ancestors ${extra.frameAncestors}`,
    "form-action 'self'",
    "base-uri 'self'",
    "object-src 'none'",
  ].join("; ");

// Весь сайт (и админка, и /api/tg/*): во фреймы нельзя.
const strictHeaders = [
  { key: "Content-Security-Policy", value: cspBase({ frameAncestors: "'none'" }) },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
];

// Только страница Mini App: её открывает Telegram (в web-версии — во фрейме), скрипт telegram-web-app.js.
const miniAppHeaders = [
  {
    key: "Content-Security-Policy",
    value: cspBase({ script: "https://telegram.org", frameAncestors: "https://web.telegram.org https://*.telegram.org" }),
  },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
];

const nextConfig: NextConfig = {
  // cacheComponents намеренно выключен: страницы админки и данные заявок не кэшируются.
  poweredByHeader: false,
  experimental: {
    // Загрузка визиток через server action (файл ≤ 3.5 МБ + служебные байты multipart; лимит Vercel 4.5 МБ).
    serverActions: { bodySizeLimit: "4mb" },
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async headers() {
    return [
      // Правила не «снимают» заголовки друг друга, поэтому /tg исключён из строгого правила регуляркой.
      { source: "/", headers: strictHeaders },
      { source: "/:path((?!tg$).+)", headers: strictHeaders },
      { source: "/tg", headers: miniAppHeaders },
    ];
  },
};

export default nextConfig;
