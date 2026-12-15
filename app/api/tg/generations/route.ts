import { signGenerationUrls } from "@/lib/storage";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { json, PAINT_USER_LIMIT, tgAuth } from "@/lib/tg-api";

// История покрасок: только свои (по проверенному telegram_user_id).
export async function POST(request: Request): Promise<Response> {
  const auth = tgAuth(request, 24 * 3600);
  if ("response" in auth) return auth.response;

  const db = createSupabaseAdminClient();
  const [{ data, error }, used] = await Promise.all([
    db
      .from("generations")
      .select("id, created_at, color, status, result_path, source_path")
      .eq("telegram_user_id", auth.user.id)
      .order("created_at", { ascending: false })
      .limit(20),
    db.rpc("generations_used_today", { p_tg: auth.user.id }),
  ]);
  if (error) return json({ error: "server_error" }, 500);

  const rows = (data ?? []) as { id: string; created_at: string; color: string; status: string; result_path: string | null; source_path: string | null }[];
  const done = rows.filter((g) => g.status === "done" && g.result_path);
  const urls = await signGenerationUrls(done.flatMap((g) => [g.result_path!, g.source_path!].filter(Boolean)));
  return json(
    {
      items: done.map((g) => ({ id: g.id, created_at: g.created_at, color: g.color, url: urls.get(g.result_path!) ?? null, sourceUrl: g.source_path ? urls.get(g.source_path) ?? null : null })),
      used: typeof used.data === "number" ? used.data : 0,
      limit: PAINT_USER_LIMIT,
    },
    200,
  );
}
