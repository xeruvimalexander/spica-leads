import Link from "next/link";
import { AdminHeader } from "@/components/admin/AdminHeader";
import { requireAdmin } from "@/lib/auth";
import { CardFlow } from "./CardFlow";

export default async function CardsPage() {
  const { email } = await requireAdmin();
  return (
    <>
      <AdminHeader email={email} />
      <main className="mx-auto max-w-4xl px-4 py-6 sm:px-6">
        <Link href="/admin" className="text-sm font-medium text-frame underline-offset-4 hover:underline">
          ← К воронке
        </Link>
        <h1 className="mt-4 font-display text-2xl font-bold text-ink">Визитка → клиент</h1>
        <p className="mt-1 text-sm text-muted">Нейросеть Gemini прочитает визитку и заполнит поля. Вы проверите и сохраните — клиент появится в воронке с источником «Визитка».</p>
        <p className="mt-3 rounded-md bg-amber/15 px-3 py-2 text-sm text-ink">
          Учебный проект: распознавание идёт через бесплатный уровень Google Gemini — Google может использовать загруженные файлы для улучшения моделей.
          Загружайте только тестовые или свои визитки, не чужие.
        </p>
        <CardFlow />
      </main>
    </>
  );
}
