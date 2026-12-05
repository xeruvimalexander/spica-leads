// Находит chat_id владельца по сообщению /start боту, пишет TELEGRAM_* в .env.local и шлёт пробное сообщение.
// Запуск: node --env-file=.secrets.local scripts/telegram-setup.mjs
import { mergeEnvFile, need } from "./envfile.mjs";

const token = need("TELEGRAM_BOT_TOKEN", process.env.TELEGRAM_BOT_TOKEN);
async function tg(method, body) {
  const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body ?? {}),
  });
  const data = await res.json().catch(() => null);
  if (!data?.ok) throw new Error(`Telegram ${method} → HTTP ${res.status}`);
  return data.result;
}

const me = await tg("getMe");
console.log(`бот: @${me.username}`);

const updates = await tg("getUpdates", { allowed_updates: ["message"] });
const chats = new Map();
for (const u of updates) {
  const chat = u.message?.chat;
  if (chat?.type === "private") chats.set(chat.id, chat);
}
if (chats.size !== 1) {
  console.error(
    chats.size === 0
      ? `Боту ещё никто не писал. Откройте @${me.username} в Telegram, нажмите «Start» и запустите скрипт снова.`
      : `Боту писали ${chats.size} разных людей — не могу понять, кто владелец. Нужна помощь пользователя.`,
  );
  process.exit(2);
}
const [chatId] = chats.keys();
mergeEnvFile(".env.local", { TELEGRAM_BOT_TOKEN: token, TELEGRAM_CHAT_ID: String(chatId) });
console.log("найден 1 личный чат, TELEGRAM_BOT_TOKEN и TELEGRAM_CHAT_ID записаны в .env.local");

await tg("sendMessage", {
  chat_id: chatId,
  text: "✅ Бот «Спица» подключён. Сюда будут приходить новые заявки с сайта.",
});
console.log("пробное сообщение отправлено");
