import "server-only";
import { formatLeadTime } from "@/lib/format";
import { SOURCE_LABELS, STAGE_LABELS, type Source } from "@/lib/crm";

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

type LeadForMessage = {
  id: string;
  name: string;
  phone: string;
  comment: string;
  created_at: string;
};

export function buildLeadMessage(lead: LeadForMessage, siteUrl?: string, source: Source = "site"): string {
  const lines = [
    "🚲 <b>Новая заявка — «Спица»</b>",
    "",
    `<b>Имя:</b> ${escapeHtml(lead.name)}`,
    `<b>Телефон:</b> ${escapeHtml(lead.phone)}`,
    ...(lead.comment ? [`<b>Комментарий:</b> ${escapeHtml(lead.comment)}`] : []),
    "",
    `<b>Время:</b> ${formatLeadTime(lead.created_at)}`,
    `<b>Источник:</b> ${SOURCE_LABELS[source]}`,
    `<b>Этап:</b> ${STAGE_LABELS.new}`,
  ];
  // Ссылку добавляем только на https-адрес из env, никогда из заголовков запроса.
  if (siteUrl && siteUrl.startsWith("https://")) {
    const href = `${siteUrl.replace(/\/+$/, "")}/admin/leads/${encodeURIComponent(lead.id)}`;
    lines.push("", `<a href="${escapeHtml(href)}">Открыть в админке</a>`);
  }
  return lines.join("\n");
}

export function buildFloodMessage(): string {
  return "⚠️ <b>Похоже на флуд:</b> за последние 10 минут слишком много заявок. Новые заявки сохраняются, но уведомления приостановлены — проверьте админку.";
}

const TELEGRAM_TIMEOUT_MS = 5000;

/** Отправляет сообщение владельцу. Никогда не бросает; в логи — только статус, без токена и данных. */
export async function sendTelegramMessage(text: string): Promise<boolean> {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const chatId = process.env.TELEGRAM_CHAT_ID;
  if (!token || !chatId) {
    console.error("telegram: бот не настроен (нет TELEGRAM_BOT_TOKEN/TELEGRAM_CHAT_ID)");
    return false;
  }
  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: chatId,
        text,
        parse_mode: "HTML",
        link_preview_options: { is_disabled: true },
      }),
      signal: AbortSignal.timeout(TELEGRAM_TIMEOUT_MS),
    });
    const body = (await res.json().catch(() => null)) as { ok?: boolean } | null;
    if (res.ok && body?.ok) return true;
    console.error(`telegram: sendMessage вернул HTTP ${res.status}`);
    return false;
  } catch (error) {
    // Сообщение ошибки fetch может содержать URL с токеном — логируем только тип.
    console.error(`telegram: запрос не выполнен (${error instanceof Error ? error.name : "unknown"})`);
    return false;
  }
}
