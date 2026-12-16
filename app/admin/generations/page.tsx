import { AdminHeader } from "@/components/admin/AdminHeader";
import { requireAdmin } from "@/lib/auth";
import { formatLeadTime } from "@/lib/format";
import { PAINT_COLORS, type PaintColor } from "@/lib/paint-colors";
import { signGenerationUrls } from "@/lib/storage";

type Row = {
  id: string;
  created_at: string;
  telegram_user_id: number;
  color: PaintColor;
  status: "pending" | "done" | "failed";
  source_path: string | null;
  result_path: string | null;
};

const STATUS: Record<Row["status"], string> = { pending: "в работе", done: "готово", failed: "ошибка" };

export default async function GenerationsPage() {
  const { supabase, email } = await requireAdmin();
  const { data, error } = await supabase
    .from("generations")
    .select("id, created_at, telegram_user_id, color, status, source_path, result_path")
    .order("created_at", { ascending: false })
    .limit(60)
    .returns<Row[]>();
  const rows = data ?? [];
  const urls = await signGenerationUrls(rows.flatMap((r) => [r.source_path, r.result_path].filter((p): p is string => !!p)));

  return (
    <>
      <AdminHeader email={email} />
      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
        <h1 className="font-display text-2xl font-bold text-ink">Покраски из Mini App</h1>
        <p className="mt-1 text-sm text-muted">Последние 60 генераций. Лимит — 5 в день на пользователя Telegram, 20 в день на всех (бесплатная квота Cloudflare).</p>
        {error && (
          <p role="alert" className="mt-4 rounded-md bg-signal/10 px-4 py-3 text-signal">
            Не удалось загрузить историю.
          </p>
        )}
        {rows.length === 0 && !error ? (
          <p className="mt-6 rounded-md bg-white px-4 py-6 text-muted ring-1 ring-line">Генераций пока нет.</p>
        ) : (
          <ul className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {rows.map((r) => (
              <li key={r.id} className="rounded-lg bg-white p-3 ring-1 ring-line">
                <div className="grid grid-cols-2 gap-2">
                  {[r.source_path, r.result_path].map((p, i) => {
                    const url = p ? urls.get(p) : undefined;
                    return url ? (
                      // eslint-disable-next-line @next/next/no-img-element -- подписанная ссылка на приватный файл
                      <img key={i} src={url} alt={i === 0 ? "Исходное фото" : "Результат"} className="aspect-square w-full rounded object-cover" />
                    ) : (
                      <div key={i} className="grid aspect-square place-items-center rounded bg-paper text-xs text-muted">
                        {i === 0 ? "нет фото" : "нет результата"}
                      </div>
                    );
                  })}
                </div>
                <p className="mt-2 text-sm text-ink">
                  <strong className="font-semibold">{PAINT_COLORS[r.color]}</strong> · {STATUS[r.status]}
                </p>
                <p className="text-xs tabular-nums text-muted">
                  {formatLeadTime(r.created_at)} · Telegram id {r.telegram_user_id}
                </p>
              </li>
            ))}
          </ul>
        )}
      </main>
    </>
  );
}
