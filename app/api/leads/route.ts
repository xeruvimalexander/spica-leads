import { createHmac } from "node:crypto";
import { getSiteUrl } from "@/lib/env";
import { validateLead } from "@/lib/leads";
import { countRecentLeads, insertLead, LeadsRepoError } from "@/lib/leads-repo";
import { buildFloodMessage, buildLeadMessage, sendTelegramMessage } from "@/lib/telegram";

const MAX_BODY_BYTES = 8 * 1024;
const WINDOW_MS = 10 * 60 * 1000;
const IP_LIMIT = 5;
const PHONE_LIMIT = 3;
const FLOOD_LIMIT = 30;

function json(data: unknown, status: number): Response {
  return Response.json(data, { status, headers: { "Cache-Control": "no-store" } });
}

function isSameOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return true; // не браузер (curl и т.п.) — остальное режут валидация и лимиты
  const host = request.headers.get("host") ?? new URL(request.url).host;
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

/** Читает тело, считая реальные байты; null — если больше лимита. */
async function readBodyLimited(request: Request, limit: number): Promise<string | null> {
  if (!request.body) return "";
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > limit) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  return new TextDecoder().decode(Buffer.concat(chunks));
}

function isHoneypotFilled(body: unknown): boolean {
  if (typeof body !== "object" || body === null || !("website" in body)) return false;
  const value = (body as { website: unknown }).website;
  return typeof value === "string" ? value.trim() !== "" : Boolean(value);
}

/** На Vercel x-real-ip / x-forwarded-for выставляет сама платформа. */
function getClientIp(request: Request): string | null {
  const real = request.headers.get("x-real-ip")?.trim();
  if (real) return real;
  return request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || null;
}

function hashIp(ip: string | null): string | null {
  const salt = process.env.RATE_LIMIT_SALT;
  if (!ip || !salt) return null;
  return createHmac("sha256", salt).update(ip).digest("hex");
}

export async function POST(request: Request): Promise<Response> {
  const contentType = request.headers.get("content-type")?.toLowerCase() ?? "";
  if (!contentType.startsWith("application/json")) return json({ error: "unsupported_media_type" }, 415);
  if (!isSameOrigin(request)) return json({ error: "forbidden" }, 403);

  const raw = await readBodyLimited(request, MAX_BODY_BYTES);
  if (raw === null) return json({ error: "payload_too_large" }, 413);

  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return json({ error: "bad_json" }, 400);
  }

  // Ловушка для ботов: делаем вид, что всё хорошо, но ничего не сохраняем.
  if (isHoneypotFilled(body)) return json({ ok: true }, 200);

  const result = validateLead(body);
  if (!result.ok) return json({ errors: result.errors }, 400);

  try {
    const since = new Date(Date.now() - WINDOW_MS);
    const ipHash = hashIp(getClientIp(request));
    const [byIp, byPhone, total] = await Promise.all([
      ipHash ? countRecentLeads({ ipHash }, since) : Promise.resolve(0),
      countRecentLeads({ phone: result.data.phone }, since),
      countRecentLeads({}, since),
    ]);
    if (byIp >= IP_LIMIT || byPhone >= PHONE_LIMIT) return json({ error: "rate_limited" }, 429);

    const lead = await insertLead({ ...result.data, ip_hash: ipHash });

    // Заявка уже сохранена: сбой Telegram не влияет на ответ клиенту.
    if (total < FLOOD_LIMIT) {
      await sendTelegramMessage(buildLeadMessage(lead, getSiteUrl()));
    } else if (total === FLOOD_LIMIT) {
      await sendTelegramMessage(buildFloodMessage());
    }
    return json({ ok: true }, 201);
  } catch (error) {
    const code = error instanceof LeadsRepoError ? `${error.operation}:${error.code}` : "unexpected";
    console.error(`leads: не удалось сохранить заявку (${code})`);
    return json({ error: "server_error" }, 500);
  }
}
