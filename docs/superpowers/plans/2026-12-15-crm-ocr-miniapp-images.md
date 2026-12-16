# ДЗ №2 «Спица»: CRM, визитки через Claude, Telegram Mini App, покраска через Gemini — план

Выбор пользователя (2026-12-15, AskUserQuestion): визитки → CRM; Mini App «каталог услуг и заявка»; генерация «покраска велосипеда» через Gemini (Nano Banana). Срок сдачи 16.12 23:59. Всё в том же проекте Next.js 16.5 + Supabase + Vercel, бот @secterrrrrrrrr_bot.

## Зачем
Сайт из ДЗ №1 → рабочая система: воронка CRM с историей, визитки распознаёт Claude, у бизнеса Mini App в Telegram, клиенты «перекрашивают» свой велосипед нейросетью.

## Данные (миграция 0002)
- `leads`: + `stage` (enum `lead_stage`: new «Новая», contacted «Связались», diagnosis «Диагностика», in_repair «В ремонте», paid «Оплачено», rejected «Отказ»; default new), + `source` (enum `lead_source`: site «Сайт», manual «Вручную», card «Визитка», telegram «Telegram»; default site), + `notes` text default '' (≤5000), + `company`, `email`, `position` (null, ≤200), + `telegram_user_id` bigint null, + `card_path` text null. Перенос `status` → `stage` (new→new, in_progress→in_repair, closed→paid), затем колонка `status` и её grant/enum удаляются. CHECK комментария ослабляется до ≤1000 (у ручных/визиток комментария может не быть; форма сайта по-прежнему требует 3+).
- `lead_stage_history(id, lead_id → leads on delete cascade, from_stage null, to_stage, changed_at default now())`: пишется ТРИГГЕРОМ на insert и на update of stage (security definer, search_path ''), так что история не зависит от кода приложения. Существующим заявкам — стартовая запись.
- `generations(id, created_at, telegram_user_id bigint not null, color text, source_path, result_path, status)`.
- RLS на всех таблицах. Права authenticated (дальше режет `is_admin()`): leads — select, insert(name, phone, comment, source, company, email, position, notes, card_path) с `with check (is_admin() and source in ('manual','card'))`, update(stage, notes); history — select; generations — select. anon — ничего. service_role — явные grant (замечание ревью ДЗ №1).
- Storage: приватные бакеты `cards` и `generations` (без публичного доступа, без политик для anon/authenticated). Файлы отдаются только подписанными ссылками на 10 мин, которые сервер выдаёт после проверки прав.

## Блок 1 — CRM
- `/admin` → доска: колонки по 6 этапам (горизонтальная прокрутка на телефоне), карточка: имя, телефон, бейдж источника, дата. Счётчики в заголовках колонок.
- `/admin/leads/[id]`: имя, телефон, источник, дата, компания/почта (если есть), заметки (форма сохранения), кнопки перевода на любой этап, история переходов с датами (Europe/Chisinau), ссылка «Оригинал визитки» (подписанная, только для card).
- `/admin/leads/new`: ручное добавление (имя, телефон обяз., комментарий/заметки опц.) → source manual, stage new. Через сессию пользователя (RLS insert).
- Заявка с сайта: как раньше + source site (default), stage new, уведомление в Telegram.
- Все страницы/actions — `requireAdmin()`; redirect только на `/admin/leads/${uuid}`.

## Блок 2 — визитки через Claude API
- `/admin/cards`: загрузка фото (jpeg/png/webp) или PDF ≤ 5 МБ (проверка по сигнатуре байтов, не по имени). В браузере фото уменьшается до 1600px перед отправкой.
- Server action `recognizeCard`: requireAdmin → файл в бакет `cards/<uuid>.<ext>` → Claude (`claude-haiku-5-5`, image/document block + tool с JSON-схемой `{is_business_card, name, phone, company, position, email}`) → если не визитка: файл удаляется, сообщение «Это не похоже на визитку — загрузите фото или PDF визитки», ничего не сохраняется. Ошибка API → файл удаляется, понятное сообщение.
- Экран проверки: превью оригинала + редактируемые поля (валидация как у заявки; телефон обязателен). «Сохранить в CRM» → `saveCard`: requireAdmin, `card_path` проверяется по regex `^cards/[0-9a-f-]{36}\.(jpg|png|webp|pdf)$` и существованию → insert source card. «Отмена» → файл удаляется.
- Ответ модели — только данные: подставляется в поля формы как текст, ничего не исполняется; длины режутся схемой.

## Блок 3 — Mini App
- `/tg` — клиентская страница, скрипт `https://telegram.org/js/telegram-web-app.js`. Нет `initData` (обычный браузер) → «Откройте приложение в Telegram: @secterrrrrrrrr_bot», никаких запросов к данным.
- Сервер проверяет `initData` в КАЖДОМ запросе (заголовок `X-Telegram-Init-Data`): HMAC-SHA256 по правилам Telegram (секрет = HMAC("WebAppData", bot_token)), сравнение `timingSafeEqual`, `auth_date` не старше 24 ч. Имя и `telegram_user_id` берутся только из проверенных данных.
- `POST /api/tg/me` → `{firstName}` → «Здравствуйте, {имя}!». `Telegram.WebApp.ready(); expand()`.
- Каталог услуг (те же, что на сайте) → «Записаться» → телефон + комментарий → `POST /api/tg/lead` → лид source telegram, имя из Telegram, `telegram_user_id`, stage new, уведомление владельцу. Лимиты как у формы (по telegram_user_id ≤ 3 / 10 мин).
- Кнопка меню бота: скрипт `scripts/telegram-menu.mjs` → `setChatMenuButton` (web_app url `https://spica-leads.vercel.app/tg`).
- Заголовки для `/tg`: без `X-Frame-Options`, CSP `frame-ancestors https://web.telegram.org https://*.telegram.org`, `script-src` + `https://telegram.org`. Остальные страницы — как было (DENY).

## Блок 4 — покраска через Gemini
- Во вкладке Mini App «Покрасить велосипед»: фото (уменьшается в браузере до 1024px JPEG) + цвет из списка из 8 → `POST /api/tg/paint` (multipart ≤ 3 МБ, сигнатура jpeg/png/webp).
- Сервер: initData → лимит 5 генераций за сутки (по Кишинёву) на telegram_user_id → 429 «Лимит: 5 покрасок в день. Завтра снова можно» + общий потолок 60/сутки на всех → Gemini REST `generateContent` (модель из env `GEMINI_IMAGE_MODEL`, по умолчанию `gemini-2.5-flash-image`, ключ в заголовке `x-goog-api-key`, таймаут 60 с; prompt фиксированный, цвет — только из белого списка) → исходник и результат в бакет `generations`, строка в `generations` → подписанная ссылка на результат.
- История: `GET /api/tg/generations` — только свои (по проверенному telegram_user_id); `/admin/generations` — все, с исходником и результатом.
- Браузер ходит только на наш домен; ключ Gemini только в env.

## Безопасность и ключи
- Новые env (Vercel, sensitive): `ANTHROPIC_API_KEY`, `GEMINI_API_KEY`; опц. `GEMINI_IMAGE_MODEL`, `CLAUDE_OCR_MODEL`. Деплой тем же `scripts/vercel-deploy.mjs` (allowlist файлов).
- Лимиты расходов у Anthropic и Google ставит пользователь (скриншоты).
- Логи — только коды/статусы, без ПДн, ключей, initData.

## 🔬 Проверить живьём
| Предположение | Проверка |
|---|---|
| Claude принимает image/PDF и tool-схему; id модели `claude-haiku-5-5` | скилл claude-api + живой вызов с ключом |
| Имя модели Gemini для редактирования картинок и формат ответа `inlineData` | `GET /v1beta/models` с ключом + живой вызов |
| Supabase Storage: создание приватного бакета через Management/Storage API, signed URL | живой вызов секретным ключом |
| initData: алгоритм подписи | тест с реальной строкой из Telegram после первого открытия |
| Telegram Web открывает /tg во фрейме с нашей CSP | открыть бота в web.telegram.org |

## Задачи (TDD для логики)
1. Миграция 0002 + живая проверка прав (расширить `verify-access.mjs`: аноним/не-админ не видят history/generations/storage; триггер пишет историю).
2. `lib/crm.ts` (этапы, источники, подписи, `isStage`), тесты. Доска, карточка с историей/заметками/этапами, ручное добавление; заявка с сайта → source site.
3. `lib/telegram-webapp.ts` `verifyInitData(raw, botToken, now)` — red first (валидная/подделанная/просроченная/без hash). `/api/tg/me`, `/api/tg/lead` + тесты маршрута. Страница `/tg`, заголовки, кнопка меню.
4. `lib/card-ocr.ts` (Claude, разбор ответа) + тесты с моком; страницы `/admin/cards`.
5. `lib/paint.ts` (Gemini) + `/api/tg/paint` с лимитом — тесты (лимит 429, цвет вне списка 400, без initData 401); история в Mini App и `/admin/generations`.
6. Деплой, кнопка меню, живые проверки, скриншоты.

## Правки после security-review (VERDICT: PASS, 6 замечаний medium/low — все приняты)
1. **Гонки лимитов.** Попытка генерации резервируется атомарно SQL-функцией `reserve_generation(tg_id)` (security definer, только service_role): `pg_advisory_xact_lock` по дню → счёт строк за сутки (pending+done+failed, неудачи тоже считаются) → insert `pending` или отказ (`user_limit`/`global_limit`). Так же атомарно `reserve_tg_lead(tg_id)` для заявок из Mini App; Telegram-заявки входят в общий FLOOD_LIMIT уведомлений.
2. **Заголовки.** Общее правило `source: "/((?!tg$|tg/).*)"` (DENY + `frame-ancestors 'none'`), отдельное — только для страницы `/tg` (frame-ancestors Telegram, script-src telegram.org). `/api/tg/*` попадает под общее. `img-src` + конкретный хост `https://<ref>.supabase.co` (подписанные ссылки). verify-access проверяет, что `/` и `/admin/login` по-прежнему DENY.
3. **initData.** Окно 1 ч для lead/paint (24 ч только для me), `auth_date` из будущего > 60 с — отказ, `hash` строго 64 hex до `timingSafeEqual`, в data-check-string все поля кроме `hash` (включая `signature`), повторяющиеся ключи — отказ, `user` парсится только после проверки подписи. Имя нормализуется (trim, ≤80, короче 2 → «Клиент Telegram»).
4. **card_path.** CHECK в БД по тому же regex; подписываются ссылки только из бакета `cards`; удаление при «Отмене» — по regex и только если путь не привязан к лиду. Пути generations генерирует только сервер.
5. **Файлы и вывод модели.** contentType по сигнатуре байтов; ответ Gemini сохраняется только при `image/png|image/jpeg`; бакеты с `allowed_mime_types` и `file_size_limit`; размеры — по реальным байтам; PDF ≤ 2 страниц (по счёту `/Type /Page`). Поля от Claude проходят валидацию (email строгий, телефон — тот же regex); без `dangerouslySetInnerHTML`; всё в Telegram — через `escapeHtml`.
6. **Миграция/триггер.** Полные имена в security definer, `revoke execute ... from public`, история только при `old.stage is distinct from new.stage`; CHECK цвета в `generations`; код и миграция выкатываются вместе (status удаляется одновременно с деплоем).

Модель OCR: `claude-opus-5-5` (по умолчанию скилла claude-api; env `CLAUDE_OCR_MODEL` для смены), structured outputs вместо forced tool_choice (на Opus 5.5 это 400), `effort: low`, серверный `fallbacks: "default"`, обработка `stop_reason: refusal`.

## Изменение 16.12: всё бесплатно (выбор пользователя через AskUserQuestion)
- **Визитки → Gemini Flash (бесплатный уровень AI Studio)** вместо Claude: REST `generateContent`, модель из env `GEMINI_OCR_MODEL` (по умолчанию `gemini-3.5-flash-lite`: к `gemini-2.5-flash` Google новых пользователей больше не пускает — проверено живым вызовом 16.12), ключ `GEMINI_API_KEY` в заголовке `x-goog-api-key`, файл `inline_data` (jpeg/png/webp/pdf), `responseMimeType: application/json` + `responseSchema` {is_business_card, name, phone, company, position, email}, таймаут 45 с. Ответ разбирается zod-схемой; всё остальное (сигнатура, ≤2 стр. PDF, удаление при «не визитка», экран проверки, валидация) — без изменений. `@anthropic-ai/sdk` удаляется. Отклонение от формулировки задания «через Claude API» — сознательное, объясняется в тексте сдачи. Оговорка: на бесплатном уровне Google может использовать запросы для улучшения моделей — для учебного проекта с тестовыми визитками приемлемо.
- **Покраска → Cloudflare Workers AI `@cf/black-forest-labs/flux-2-klein-4b`** (бесплатно 10 000 нейронов/сутки) вместо Gemini Image: `POST https://api.cloudflare.com/client/v4/accounts/{CF_ACCOUNT_ID}/ai/run/@cf/black-forest-labs/flux-2-klein-4b`, `Authorization: Bearer CF_AI_TOKEN` (токен только с правом Workers AI), multipart: `prompt` (фиксированный, цвет из белого списка), `input_image_0` (фото, в браузере ужато до ≤ 511 px по длинной стороне, сервер проверяет сигнатуру и ≤ 1 МБ), `width`/`height` (сервер сам выбирает 768×768 или по присланной ориентации из белого списка: 768×576 / 576×768 / 768×768), `steps` 4. Ответ — JSON, `result.image` base64 → проверка сигнатуры PNG/JPEG → сохранение. Таймаут 60 с.
- Лимиты: 5 в день на пользователя (как было), общий потолок снижен до 20 в день, чтобы не выйти за бесплатную квоту Cloudflare. Платёжные данные не нужны ни у Google, ни у Cloudflare — пункт 5 задания закрывается скриншотами «Free tier / без биллинга».
- Env: `GEMINI_API_KEY`, `CF_ACCOUNT_ID`, `CF_AI_TOKEN`; опц. `GEMINI_OCR_MODEL`, `CF_IMAGE_MODEL`. `ANTHROPIC_API_KEY`, `GEMINI_IMAGE_MODEL`, `CLAUDE_OCR_MODEL` убираются из деплоя.
