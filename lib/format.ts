// Одно форматирование времени для Telegram и админки — чтобы на скриншотах всё совпадало.
const leadTimeFormat = new Intl.DateTimeFormat("ru-RU", {
  timeZone: "Europe/Chisinau",
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});

export function formatLeadTime(value: string | Date): string {
  return leadTimeFormat.format(typeof value === "string" ? new Date(value) : value);
}
