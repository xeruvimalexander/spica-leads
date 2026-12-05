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
  const upd = await user.from("leads").update({ status: "closed" }).eq("id", seed.id).select("id");
  check("не-админ: не может сменить статус", upd.error ? true : upd.data.length === 0);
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
  const aUpd = await admin.from("leads").update({ status: "in_progress" }).eq("id", seed.id).select("id");
  check("админ: может сменить статус", !aUpd.error && aUpd.data.length === 1);
  const aName = await admin.from("leads").update({ name: "подмена" }).eq("id", seed.id).select("id");
  check("админ: не может менять другие поля (только status)", Boolean(aName.error));

  await service.from("leads").delete().eq("id", seed.id);
} finally {
  await service.auth.admin.deleteUser(tmp.user.id);
}

console.log(failed ? `\nПРОВАЛЕНО проверок: ${failed}` : "\nВсе проверки прав пройдены");
process.exit(failed ? 1 : 0);
