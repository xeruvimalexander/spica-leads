import "server-only";
import { verifyRequest, type TgUser } from "@/lib/telegram-webapp";

export function json(data: unknown, status: number): Response {
  return Response.json(data, { status, headers: { "Cache-Control": "no-store" } });
}

/** Пользователь Mini App из проверенного initData или готовый ответ 401. */
export function tgAuth(request: Request, maxAgeSec: number): { user: TgUser } | { response: Response } {
  const r = verifyRequest(request, maxAgeSec);
  if (!r.ok) return { response: json({ error: "unauthorized", message: "Откройте приложение заново из Telegram." }, 401) };
  return { user: r.user };
}

export const PAINT_USER_LIMIT = 5;
export const PAINT_GLOBAL_LIMIT = 20; // держимся внутри бесплатной квоты Cloudflare Workers AI
