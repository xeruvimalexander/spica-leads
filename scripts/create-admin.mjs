// Создаёт аккаунт владельца и выдаёт ему права админа.
// Запуск: node --env-file=.env.local scripts/create-admin.mjs [почта]
// Пароль сохраняется ВНЕ проекта: %USERPROFILE%\.spica\admin-credentials.txt
import { createClient } from "@supabase/supabase-js";
import { randomBytes } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { need } from "./envfile.mjs";

const email = process.argv[2] ?? "owner@spica.example";
const supabase = createClient(
  need("SUPABASE_URL", process.env.SUPABASE_URL),
  need("SUPABASE_SECRET_KEY", process.env.SUPABASE_SECRET_KEY),
  { auth: { persistSession: false, autoRefreshToken: false } },
);
const password = randomBytes(15).toString("base64url"); // 20 символов

let userId;
const created = await supabase.auth.admin.createUser({ email, password, email_confirm: true });
if (created.error) {
  const { data, error } = await supabase.auth.admin.listUsers({ perPage: 1000 });
  if (error) throw new Error(`listUsers: ${error.status ?? ""} ${error.code ?? ""}`);
  const existing = data.users.find((u) => u.email === email);
  if (!existing) throw new Error(`createUser: ${created.error.status ?? ""} ${created.error.code ?? ""}`);
  const upd = await supabase.auth.admin.updateUserById(existing.id, { password });
  if (upd.error) throw new Error(`updateUser: ${upd.error.code ?? ""}`);
  userId = existing.id;
  console.log("аккаунт уже был — пароль обновлён");
} else {
  userId = created.data.user.id;
  console.log("аккаунт владельца создан");
}

const { error: adminError } = await supabase.from("admins").upsert({ user_id: userId });
if (adminError) throw new Error(`admins: ${adminError.code}`);
console.log("права админа выданы");

const dir = join(homedir(), ".spica");
mkdirSync(dir, { recursive: true });
const file = join(dir, "admin-credentials.txt");
writeFileSync(file, `Админка «Спица»\nПочта: ${email}\nПароль: ${password}\n`, { encoding: "utf8", mode: 0o600 });
console.log(`логин и пароль сохранены в ${file}`);
