import "server-only";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

// Приватные бакеты: ссылки выдаёт только сервер после проверки прав, срок — 10 минут.
export const CARD_PATH_RE = /^cards\/[0-9a-f-]{36}\.(jpg|png|webp|pdf)$/;
export const GEN_PATH_RE = /^[0-9a-f-]{36}\/(source|result)\.(jpg|png|webp)$/;
const TTL = 600;

export async function signCardUrl(cardPath: unknown): Promise<string | null> {
  if (typeof cardPath !== "string" || !CARD_PATH_RE.test(cardPath)) return null;
  const { data, error } = await createSupabaseAdminClient()
    .storage.from("cards")
    .createSignedUrl(cardPath.slice("cards/".length), TTL);
  return error ? null : data.signedUrl;
}

export async function signGenerationUrls(paths: string[]): Promise<Map<string, string>> {
  const ok = paths.filter((p) => GEN_PATH_RE.test(p));
  const out = new Map<string, string>();
  if (ok.length === 0) return out;
  const { data, error } = await createSupabaseAdminClient().storage.from("generations").createSignedUrls(ok, TTL);
  if (error || !data) return out;
  for (const item of data) if (item.path && item.signedUrl) out.set(item.path, item.signedUrl);
  return out;
}
