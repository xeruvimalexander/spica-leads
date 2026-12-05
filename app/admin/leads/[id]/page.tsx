import Link from "next/link";
import { notFound } from "next/navigation";
import { updateLeadStatus } from "@/app/admin/actions";
import { AdminHeader } from "@/components/admin/AdminHeader";
import { StatusBadge } from "@/components/admin/StatusBadge";
import { requireAdmin } from "@/lib/auth";
import { formatLeadTime } from "@/lib/format";
import { isUuid, LEAD_STATUSES, STATUS_LABELS, type LeadStatus } from "@/lib/leads";

const NOTICES: Record<string, { text: string; tone: "ok" | "error" }> = {
  saved: { text: "Статус сохранён.", tone: "ok" },
  status: { text: "Выберите статус из списка.", tone: "error" },
  save: { text: "Не удалось сохранить статус. Обновите страницу и попробуйте снова.", tone: "error" },
};

export default async function LeadPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { id } = await params;
  if (!isUuid(id)) notFound();

  const { supabase, email } = await requireAdmin();
  const { data: lead } = await supabase
    .from("leads")
    .select("id, created_at, name, phone, comment, status")
    .eq("id", id)
    .maybeSingle<{ id: string; created_at: string; name: string; phone: string; comment: string; status: LeadStatus }>();
  if (!lead) notFound();

  const sp = await searchParams;
  const notice = sp.saved === "1" ? NOTICES.saved : typeof sp.e === "string" ? NOTICES[sp.e] : undefined;

  return (
    <>
      <AdminHeader email={email} />
      <main className="mx-auto max-w-2xl px-4 py-6 sm:px-6">
        <Link href="/admin" className="text-sm font-medium text-frame underline-offset-4 hover:underline">
          К списку заявок
        </Link>

        <div className="mt-4 flex flex-wrap items-center gap-3">
          <h1 className="font-display text-2xl font-bold text-ink">{lead.name}</h1>
          <StatusBadge status={lead.status} />
        </div>

        {notice && (
          <p
            role={notice.tone === "error" ? "alert" : "status"}
            className={`mt-4 rounded-md px-4 py-2.5 text-sm font-medium ${
              notice.tone === "ok" ? "bg-ok/10 text-ok" : "bg-signal/10 text-signal"
            }`}
          >
            {notice.text}
          </p>
        )}

        <dl className="mt-6 divide-y divide-line rounded-lg bg-white ring-1 ring-line">
          <Row term="Создана">
            <span className="tabular-nums">{formatLeadTime(lead.created_at)}</span>
          </Row>
          <Row term="Телефон">
            <a href={`tel:${lead.phone}`} className="tabular-nums text-frame underline underline-offset-4">
              {lead.phone}
            </a>
          </Row>
          <Row term="Комментарий">
            <p className="whitespace-pre-wrap break-words">{lead.comment}</p>
          </Row>
        </dl>

        <section aria-labelledby="status-title" className="mt-8">
          <h2 id="status-title" className="font-semibold text-ink">
            Статус заявки
          </h2>
          <form action={updateLeadStatus} className="mt-3 flex flex-wrap gap-2">
            <input type="hidden" name="id" value={lead.id} />
            {LEAD_STATUSES.map((status) => {
              const current = status === lead.status;
              return (
                <button
                  key={status}
                  type="submit"
                  name="status"
                  value={status}
                  disabled={current}
                  aria-pressed={current}
                  className={`rounded-md px-4 py-2 text-sm font-medium ${
                    current
                      ? "cursor-default bg-ink text-white"
                      : "bg-white text-ink ring-1 ring-line hover:ring-ink/50"
                  }`}
                >
                  {current ? `${STATUS_LABELS[status]} (сейчас)` : `Отметить «${STATUS_LABELS[status]}»`}
                </button>
              );
            })}
          </form>
        </section>
      </main>
    </>
  );
}

function Row({ term, children }: { term: string; children: React.ReactNode }) {
  return (
    <div className="grid gap-1 px-4 py-3 sm:grid-cols-[8rem_1fr] sm:gap-4">
      <dt className="text-sm text-muted">{term}</dt>
      <dd className="text-ink">{children}</dd>
    </div>
  );
}
