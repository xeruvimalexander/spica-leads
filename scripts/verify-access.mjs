// Живая проверка прав в Supabase: аноним и вошедший не-админ не видят и не меняют заявки, админ видит.
// Запуск: node --env-file=.env.local scripts/verify-access.mjs
// Печатает только PASS/FAIL и HTTP-статусы, без данных и ключей.
import { createClient } from "@supabase/supabase-js";
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { need } from "./envfile.mjs";

const url = need("SUPABASE_URL", process.env.SUPABASE_URL);
const pub = need("SUPABASE_PUBLISHABLE_KEY", process.env.SUPABASE_PUBLISHABLE_KEY);
const secret = need("SUPABASE_SECRET_KEY", process.env.SUPABASE_SECRET_KEY);
let failed = 0;
const check = (name, ok, detail = "") => {
  if (!ok) failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  (${detail})` : ""}`);
};
const noSession = { auth: { persistSession: false, autoRefreshToken: false } };

async function anon(method, path, body) {
  const res = await fetch(`${url}${path}`, {
    method,
    headers: { apikey: pub, "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  return { status: res.status, text };
}

// --- Аноним
const a1 = await anon("GET", "/rest/v1/leads?select=id");
check("аноним: чтение leads запрещено", a1.status >= 400 || a1.text === "[]", `HTTP ${a1.status}`);
const a2 = await anon("POST", "/rest/v1/leads", { name: "Тест", phone: "+37360000000", comment: "аноним" });
check("аноним: вставка в leads запрещена", a2.status >= 400, `HTTP ${a2.status}`);
const a3 = await anon("GET", "/rest/v1/admins?select=user_id");
check("аноним: чтение admins запрещено", a3.status >= 400 || a3.text === "[]", `HTTP ${a3.status}`);
const a4 = await anon("POST", "/rest/v1/rpc/is_admin", {});
check("аноним: rpc is_admin запрещён", a4.status >= 400, `HTTP ${a4.status}`);
const a5 = await anon("POST", "/graphql/v1", { query: "{ leadsCollection { edges { node { id name } } } }" });
check("аноним: GraphQL не отдаёт leads", !/"name"\s*:\s*"/.test(a5.text), `HTTP ${a5.status}`);
for (const t of ["lead_stage_history", "generations"]) {
  const r = await anon("GET", `/rest/v1/${t}?select=id`);
  check(`аноним: чтение ${t} запрещено`, r.status >= 400 || r.text === "[]", `HTTP ${r.status}`);
}
for (const [fn, body] of [["reserve_generation", { p_tg: 1, p_color: "red", p_user_limit: 99, p_global_limit: 99 }], ["insert_tg_lead", { p_tg: 1, p_name: "Взлом", p_phone: "+37360000000", p_comment: "x", p_limit: 9 }], ["generations_used_today", { p_tg: 1 }]]) {
  const r = await anon("POST", `/rest/v1/rpc/${fn}`, body);
  check(`аноним: rpc ${fn} запрещён`, r.status >= 400, `HTTP ${r.status}`);
}
for (const b of ["cards", "generations"]) {
  const r = await anon("POST", `/storage/v1/object/list/${b}`, { prefix: "", limit: 5 });
  check(`аноним: список файлов ${b} закрыт`, r.status >= 400 || r.text === "[]", `HTTP ${r.status}`);
}
const a6 = await anon("POST", "/auth/v1/signup", { email: `x${Date.now()}@spica.example`, password: randomBytes(12).toString("hex") });
check("регистрация новых пользователей выключена", a6.status >= 400, `HTTP ${a6.status}`);

// --- Вошедший пользователь НЕ из admins
const service = createClient(url, secret, noSession);
const tmpEmail = `not-admin-${Date.now()}@spica.example`;
const tmpPass = randomBytes(16).toString("base64url");
const { data: tmp, error: tmpErr } = await service.auth.admin.createUser({ email: tmpEmail, password: tmpPass, email_confirm: true });
if (tmpErr) throw new Error(`не создать временного пользователя: ${tmpErr.code}`);
try {
  // Нужна хотя бы одна заявка, чтобы «пусто» что-то значило.
  const { data: seed } = await service
    .from("leads")
    .insert({ name: "Проверка прав", phone: "+37360000001", comment: "служебная запись verify-access" })
    .select("id")
    .single();

  const user = createClient(url, pub, noSession);
  const { error: signErr } = await user.auth.signInWithPassword({ email: tmpEmail, password: tmpPass });
  check("не-админ: вход проходит (аккаунт существует)", !signErr);
  const sel = await user.from("leads").select("id");
  check("не-админ: видит 0 заявок", !sel.error ? sel.data.length === 0 : true, sel.error ? `ошибка ${sel.error.code}` : `строк ${sel.data.length}`);
  const upd = await user.from("leads").update({ stage: "paid" }).eq("id", seed.id).select("id");
  check("не-админ: не может сменить этап", upd.error ? true : upd.data.length === 0);
  const uIns = await user.from("leads").insert({ name: "Чужой", phone: "+37360000002", source: "manual" }).select("id");
  check("не-админ: не может добавить клиента", Boolean(uIns.error));
  const uHist = await user.from("lead_stage_history").select("id");
  check("не-админ: история этапов пуста", !uHist.error ? uHist.data.length === 0 : true);
  const uRpc = await user.rpc("reserve_generation", { p_tg: 1, p_color: "red", p_user_limit: 99, p_global_limit: 99 });
  check("не-админ: rpc reserve_generation запрещён", Boolean(uRpc.error));
  const nm = await user.from("leads").update({ name: "взлом" }).eq("id", seed.id).select("id");
  check("не-админ: не может менять имя", Boolean(nm.error) || nm.data.length === 0);
  const rpc = await user.rpc("is_admin");
  check("не-админ: is_admin() = false", rpc.data === false);

  // --- Админ
  const creds = readFileSync(join(homedir(), ".spica", "admin-credentials.txt"), "utf8");
  const email = creds.match(/Почта: (.+)/)[1].trim();
  const password = creds.match(/Пароль: (.+)/)[1].trim();
  const admin = createClient(url, pub, noSession);
  const { error: aErr } = await admin.auth.signInWithPassword({ email, password });
  check("админ: вход проходит", !aErr);
  const aSel = await admin.from("leads").select("id");
  check("админ: видит заявки", !aSel.error && aSel.data.length >= 1, aSel.error ? aSel.error.code : `строк ${aSel.data.length}`);
  const aUpd = await admin.from("leads").update({ stage: "diagnosis" }).eq("id", seed.id).select("id");
  check("админ: может сменить этап", !aUpd.error && aUpd.data.length === 1);
  const hist = await admin.from("lead_stage_history").select("from_stage, to_stage").eq("lead_id", seed.id).order("id");
  check("триггер: история new → diagnosis записана", !hist.error && hist.data.length === 2 && hist.data[1].from_stage === "new" && hist.data[1].to_stage === "diagnosis");
  const aNotes = await admin.from("leads").update({ notes: "проверка" }).eq("id", seed.id).select("id");
  check("админ: может менять заметки", !aNotes.error && aNotes.data.length === 1);
  const aName = await admin.from("leads").update({ name: "подмена" }).eq("id", seed.id).select("id");
  check("админ: не может менять имя (только stage/notes)", Boolean(aName.error));
  const aSrc = await admin.from("leads").update({ source: "site" }).eq("id", seed.id).select("id");
  check("админ: не может менять источник", Boolean(aSrc.error));
  const aHistIns = await admin.from("lead_stage_history").insert({ lead_id: seed.id, to_stage: "paid" });
  check("админ: не может подделать историю", Boolean(aHistIns.error));
  const ins = await admin.from("leads").insert({ name: "Ручной Тест", phone: "+37360000003", source: "manual" }).select("id").single();
  check("админ: может добавить клиента вручную", !ins.error);
  if (ins.data) await service.from("leads").delete().eq("id", ins.data.id);
  const insTg = await admin.from("leads").insert({ name: "Подмена ТГ", phone: "+37360000004", source: "telegram" }).select("id");
  check("админ: не может создать «Telegram»-заявку", Boolean(insTg.error));
  const insPath = await admin.from("leads").insert({ name: "Путь Тест", phone: "+37360000005", source: "card", card_path: "cards/../generations/x.png" }).select("id");
  check("админ: чужой card_path отклоняется БД", Boolean(insPath.error));
  const aStore = await admin.storage.from("cards").list("", { limit: 5 });
  check("админ (сессия): прямого доступа к бакету cards нет", Boolean(aStore.error) || aStore.data.length === 0);

  await service.from("leads").delete().eq("id", seed.id);
} finally {
  await service.auth.admin.deleteUser(tmp.user.id);
}

console.log(failed ? `\nПРОВАЛЕНО проверок: ${failed}` : "\nВсе проверки прав пройдены");
process.exit(failed ? 1 : 0);
