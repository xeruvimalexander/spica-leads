// Ставит боту кнопку меню, открывающую Mini App. Запуск:
// node --env-file=.env.local scripts/telegram-menu.mjs https://spica-leads.vercel.app/tg
import { need } from "./envfile.mjs";

const token = need("TELEGRAM_BOT_TOKEN", process.env.TELEGRAM_BOT_TOKEN);
const url = process.argv[2];
if (!url || !/^https:\/\/[a-z0-9.-]+\/tg$/.test(url)) {
  console.error("Укажите https-адрес страницы вида https://example.vercel.app/tg");
  process.exit(1);
}
async function call(method, body) {
  const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  console.log(`${method}: ${data.ok ? "ok" : `ошибка ${res.status} ${data.description ?? ""}`}`);
  if (!data.ok) process.exit(1);
}
await call("setChatMenuButton", { menu_button: { type: "web_app", text: "Спица", web_app: { url } } });
await call("setMyDescription", { description: "Веломастерская «Спица»: запись на ремонт и примерка нового цвета рамы. Нажмите «Спица» внизу." });
