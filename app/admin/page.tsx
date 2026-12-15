import Link from "next/link";
import { AdminHeader } from "@/components/admin/AdminHeader";
import { Board, type BoardLead } from "@/components/admin/Board";
import { requireAdmin } from "@/lib/auth";
import { type Source, type Stage } from "@/lib/crm";
import { formatLeadTime } from "@/lib/format";

type Row = { id: string; created_at: string; name: string; phone: string; source: Source; stage: Stage };

export default async function AdminBoardPage() {
  const { supabase, email } = await requireAdmin();
  const { data, error } = await supabase
    .from("leads")
    .select("id, created_at, name, phone, source, stage")
    .order("created_at", { ascending: false })
    .limit(500);

  const leads: BoardLead[] = ((data ?? []) as Row[]).map((r) => ({
    id: r.id,
    name: r.name,
    phone: r.phone,
    source: r.source,
    stage: r.stage,
    createdLabel: formatLeadTime(r.created_at),
  }));

  return (
    <>
      <AdminHeader email={email} />
      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
        <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="font-display text-2xl font-bold text-ink">Воронка</h1>
            <p className="mt-1 text-sm text-muted">Перетащите карточку в другую колонку или выберите этап в карточке. Новые сверху.</p>
          </div>
          <div className="flex gap-2">
            <Link href="/admin/leads/new" className="rounded-md bg-frame px-4 py-2 text-sm font-semibold text-white hover:bg-frame-dark">
              + Добавить клиента
            </Link>
            <Link href="/admin/cards" className="rounded-md bg-white px-4 py-2 text-sm font-semibold text-ink ring-1 ring-line hover:ring-ink/40">
              Распознать визитку
            </Link>
          </div>
        </div>
        {error ? (
          <p role="alert" className="rounded-md bg-signal/10 px-4 py-3 text-signal">
            Не удалось загрузить клиентов. Обновите страницу.
          </p>
        ) : (
          <Board initial={leads} />
        )}
      </main>
    </>
  );
}
