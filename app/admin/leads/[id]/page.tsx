import Link from "next/link";
import { notFound } from "next/navigation";
import { moveLeadStage, saveNotes } from "@/app/admin/actions";
import { AdminHeader } from "@/components/admin/AdminHeader";
import { SourceBadge, StageBadge } from "@/components/admin/Badges";
import { requireAdmin } from "@/lib/auth";
import { STAGES, STAGE_LABELS, type Source, type Stage } from "@/lib/crm";
import { formatLeadTime } from "@/lib/format";
import { isUuid } from "@/lib/leads";
import { signCardUrl } from "@/lib/storage";

type Lead = {
  id: string;
  created_at: string;
  name: string;
  phone: string;
  comment: string;
  notes: string;
  stage: Stage;
  source: Source;
  company: string | null;
  email: string | null;
  position: string | null;
  card_path: string | null;
};
type HistoryRow = { id: number; from_stage: Stage | null; to_stage: Stage; changed_at: string };

const NOTICES: Record<string, { text: string; tone: "ok" | "error" }> = {
  stage: { text: "Этап изменён.", tone: "ok" },
  notes: { text: "Заметки сохранены.", tone: "ok" },
  created: { text: "Клиент добавлен в воронку.", tone: "ok" },
  e_stage: { text: "Выберите этап из списка.", tone: "error" },
  e_notes: { text: "Заметки — не длиннее 5000 символов.", tone: "error" },
  e_save: { text: "Не удалось сохранить. Обновите страницу и попробуйте снова.", tone: "error" },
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
  const [{ data: lead }, { data: history }] = await Promise.all([
    supabase
      .from("leads")
      .select("id, created_at, name, phone, comment, notes, stage, source, company, email, position, card_path")
      .eq("id", id)
      .maybeSingle<Lead>(),
    supabase
      .from("lead_stage_history")
      .select("id, from_stage, to_stage, changed_at")
      .eq("lead_id", id)
      .order("changed_at", { ascending: false })
      .order("id", { ascending: false })
      .returns<HistoryRow[]>(),
  ]);
  if (!lead) notFound();

  const cardUrl = lead.source === "card" ? await signCardUrl(lead.card_path) : null;
  const isPdf = lead.card_path?.endsWith(".pdf");

  const sp = await searchParams;
  const key = typeof sp.saved === "string" ? sp.saved : typeof sp.e === "string" ? `e_${sp.e}` : "";
  const notice = Object.hasOwn(NOTICES, key) ? NOTICES[key] : undefined;

  return (
    <>
      <AdminHeader email={email} />
      <main className="mx-auto max-w-3xl px-4 py-6 sm:px-6">
        <Link href="/admin" className="text-sm font-medium text-frame underline-offset-4 hover:underline">
          ← К воронке
        </Link>

        <div className="mt-4 flex flex-wrap items-center gap-3">
          <h1 className="font-display text-2xl font-bold text-ink">{lead.name}</h1>
          <StageBadge stage={lead.stage} />
          <SourceBadge source={lead.source} />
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
          <Row term="Создан">
            <span className="tabular-nums">{formatLeadTime(lead.created_at)}</span>
          </Row>
          <Row term="Телефон">
            <a href={`tel:${lead.phone}`} className="tabular-nums text-frame underline underline-offset-4">
              {lead.phone}
            </a>
          </Row>
          {lead.company && <Row term="Компания">{lead.company}</Row>}
          {lead.position && <Row term="Должность">{lead.position}</Row>}
          {lead.email && (
            <Row term="Почта">
              <a href={`mailto:${lead.email}`} className="text-frame underline underline-offset-4">
                {lead.email}
              </a>
            </Row>
          )}
          {lead.comment && (
            <Row term="Комментарий">
              <p className="whitespace-pre-wrap break-words">{lead.comment}</p>
            </Row>
          )}
          {lead.source === "card" && (
            <Row term="Оригинал">
              {cardUrl ? (
                <a href={cardUrl} target="_blank" rel="noopener noreferrer" className="group inline-block">
                  {isPdf ? (
                    <span className="text-frame underline underline-offset-4">Открыть PDF визитки</span>
                  ) : (
                    // eslint-disable-next-line @next/next/no-img-element -- подписанная ссылка на приватный файл
                    <img src={cardUrl} alt="Оригинал визитки" className="max-h-56 rounded-md ring-1 ring-line group-hover:ring-frame" />
                  )}
                </a>
              ) : (
                <span className="text-muted">Файл недоступен</span>
              )}
            </Row>
          )}
        </dl>

        <section aria-labelledby="stage-title" className="mt-8">
          <h2 id="stage-title" className="font-semibold text-ink">
            Этап воронки
          </h2>
          <form action={moveLeadStage} className="mt-3 flex flex-wrap gap-2">
            <input type="hidden" name="id" value={lead.id} />
            {STAGES.map((stage) => {
              const current = stage === lead.stage;
              return (
                <button
                  key={stage}
                  type="submit"
                  name="stage"
                  value={stage}
                  disabled={current}
                  aria-pressed={current}
                  className={`rounded-md px-3.5 py-2 text-sm font-medium ${
                    current ? "cursor-default bg-ink text-white" : "bg-white text-ink ring-1 ring-line hover:ring-ink/50"
                  }`}
                >
                  {STAGE_LABELS[stage]}
                  {current && " ✓"}
                </button>
              );
            })}
          </form>
        </section>

        <section aria-labelledby="notes-title" className="mt-8">
          <h2 id="notes-title" className="font-semibold text-ink">
            Заметки
          </h2>
          <form action={saveNotes} className="mt-3">
            <input type="hidden" name="id" value={lead.id} />
            <textarea
              name="notes"
              defaultValue={lead.notes}
              maxLength={5000}
              rows={4}
              placeholder="Что обсудили, когда перезвонить, что с велосипедом…"
              className="w-full rounded-md border border-line bg-white px-3 py-2 text-ink"
            />
            <button type="submit" className="mt-2 rounded-md bg-frame px-4 py-2 text-sm font-semibold text-white hover:bg-frame-dark">
              Сохранить заметки
            </button>
          </form>
        </section>

        <section aria-labelledby="history-title" className="mt-8">
          <h2 id="history-title" className="font-semibold text-ink">
            История этапов
          </h2>
          <ol className="mt-3 space-y-2 border-l-2 border-line pl-4">
            {(history ?? []).map((h) => (
              <li key={h.id} className="text-sm">
                <span className="tabular-nums text-muted">{formatLeadTime(h.changed_at)}</span>{" "}
                {h.from_stage ? (
                  <>
                    {STAGE_LABELS[h.from_stage]} → <strong className="font-semibold">{STAGE_LABELS[h.to_stage]}</strong>
                  </>
                ) : (
                  <>
                    Создан на этапе <strong className="font-semibold">{STAGE_LABELS[h.to_stage]}</strong>
                  </>
                )}
              </li>
            ))}
          </ol>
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
