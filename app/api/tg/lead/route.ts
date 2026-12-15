import { getSiteUrl } from "@/lib/env";
import { validateLead } from "@/lib/leads";
import { countRecentLeads } from "@/lib/leads-repo";
import { findService } from "@/lib/services";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { buildFloodMessage, buildLeadMessage, sendTelegramMessage } from "@/lib/telegram";
import { tgDisplayName } from "@/lib/telegram-webapp";
import { json, tgAuth } from "@/lib/tg-api";

const MAX_BODY = 4 * 1024;
const TG_LIMIT = 3; // заявок за 10 минут на пользователя Telegram (проверяется в БД атомарно)
const FLOOD_LIMIT = 30;

export async function POST(request: Request): Promise<Response> {
  const auth = tgAuth(request, 3600);
  if ("response" in auth) return auth.response;
  if (!(request.headers.get("content-type") ?? "").toLowerCase().startsWith("application/json")) {
    return json({ error: "unsupported_media_type" }, 415);
  }
  const raw = await request.text();
  if (new TextEncoder().encode(raw).length > MAX_BODY) return json({ error: "payload_too_large" }, 413);

  let body: Record<string, unknown>;
  try {
    const parsed = JSON.parse(raw);
    body = typeof parsed === "object" && parsed !== null ? parsed : {};
  } catch {
    return json({ error: "bad_json" }, 400);
  }

  const service = findService(body.service);
  if (!service) return json({ errors: { service: "Выберите услугу из списка" } }, 400);
  const extra = typeof body.comment === "string" ? body.comment.trim() : "";
  const result = validateLead({
    name: tgDisplayName(auth.user), // имя — только из проверенных данных Telegram
    phone: body.phone,
    comment: `Услуга: ${service.work}${extra ? `. ${extra}` : ""}`,
  });
  if (!result.ok) return json({ errors: result.errors }, 400);

  try {
    const total = await countRecentLeads({}, new Date(Date.now() - 10 * 60 * 1000));
    const { data, error } = await createSupabaseAdminClient().rpc("insert_tg_lead", {
      p_tg: auth.user.id,
      p_name: result.data.name,
      p_phone: result.data.phone,
      p_comment: result.data.comment,
      p_limit: TG_LIMIT,
    });
    if (error || !data) throw new Error(error?.code ?? "no_data");
    const r = data as { ok: boolean; id?: string; created_at?: string };
    if (!r.ok || !r.id || !r.created_at) {
      return json({ error: "rate_limited", message: "Слишком много заявок подряд. Попробуйте через 10 минут." }, 429);
    }

    if (total < FLOOD_LIMIT) {
      await sendTelegramMessage(buildLeadMessage({ ...result.data, id: r.id, created_at: r.created_at }, getSiteUrl(), "telegram"));
    } else if (total === FLOOD_LIMIT) {
      await sendTelegramMessage(buildFloodMessage());
    }
    return json({ ok: true }, 201);
  } catch (err) {
    console.error(`tg-lead: не удалось сохранить (${err instanceof Error ? err.message.slice(0, 40) : "unexpected"})`);
    return json({ error: "server_error" }, 500);
  }
}
