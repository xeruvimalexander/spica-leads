import Link from "next/link";
import { AdminHeader } from "@/components/admin/AdminHeader";
import { StatusBadge } from "@/components/admin/StatusBadge";
import { requireAdmin } from "@/lib/auth";
import { formatLeadTime } from "@/lib/format";
import { parseStatusFilter, type LeadStatus } from "@/lib/leads";

type LeadRow = {
  id: string;
  created_at: string;
  name: string;
  phone: string;
  comment: string;
  status: LeadStatus;
};

const TABS: { status: LeadStatus | null; label: string }[] = [
  { status: null, label: "Все" },
  { status: "new", label: "Новые" },
  { status: "in_progress", label: "В работе" },
  { status: "closed", label: "Закрытые" },
];

export default async function AdminLeadsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { supabase, email } = await requireAdmin();
  const filter = parseStatusFilter((await searchParams).status);

  let query = supabase
    .from("leads")
    .select("id, created_at, name, phone, comment, status")
    .order("created_at", { ascending: false })
    .limit(200);
  if (filter) query = query.eq("status", filter);

  const countFor = (status: LeadStatus | null) => {
    const q = supabase.from("leads").select("id", { count: "exact", head: true });
    return status ? q.eq("status", status) : q;
  };

  const [list, ...counts] = await Promise.all([query, ...TABS.map((tab) => countFor(tab.status))]);
  const leads = (list.data ?? []) as LeadRow[];
  const countByTab = counts.map((c) => c.count ?? 0);

  return (
    <>
      <AdminHeader email={email} />
      <main className="mx-auto max-w-4xl px-4 py-6 sm:px-6">
        <h1 className="font-display text-2xl font-bold text-ink">Заявки</h1>

        <nav aria-label="Фильтр по статусу" className="mt-4 flex flex-wrap gap-2">
          {TABS.map((tab, i) => {
            const active = tab.status === filter;
            return (
              <Link
                key={tab.label}
                href={tab.status ? `/admin?status=${tab.status}` : "/admin"}
                aria-current={active ? "page" : undefined}
                className={`rounded-full px-4 py-1.5 text-sm font-medium ${
                  active ? "bg-ink text-white" : "bg-white text-ink ring-1 ring-line hover:ring-ink/40"
                }`}
              >
                {tab.label} <span className={active ? "text-white/70" : "text-muted"}>{countByTab[i]}</span>
              </Link>
            );
          })}
        </nav>

        {list.error ? (
          <p role="alert" className="mt-6 rounded-md bg-signal/10 px-4 py-3 text-signal">
            Не удалось загрузить заявки. Обновите страницу.
          </p>
        ) : leads.length === 0 ? (
          <p className="mt-6 rounded-md bg-white px-4 py-6 text-muted ring-1 ring-line">
            {filter ? "Заявок с таким статусом нет." : "Заявок пока нет. Новые появятся здесь и придут в Telegram."}
          </p>
        ) : (
          <ul className="mt-6 divide-y divide-line overflow-hidden rounded-lg bg-white ring-1 ring-line">
            {leads.map((lead) => (
              <li key={lead.id}>
                <Link
                  href={`/admin/leads/${lead.id}`}
                  className="grid gap-1 px-4 py-3 hover:bg-paper sm:grid-cols-[9.5rem_1fr_auto] sm:items-baseline sm:gap-4"
                >
                  <span className="text-sm tabular-nums text-muted">{formatLeadTime(lead.created_at)}</span>
                  <span className="min-w-0">
                    <span className="font-semibold text-ink">{lead.name}</span>{" "}
                    <span className="tabular-nums text-muted">{lead.phone}</span>
                    <span className="mt-0.5 block truncate text-sm text-ink/80">{lead.comment}</span>
                  </span>
                  <span>
                    <StatusBadge status={lead.status} />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
        {leads.length === 200 && (
          <p className="mt-3 text-sm text-muted">Показаны последние 200 заявок.</p>
        )}
      </main>
    </>
  );
}
