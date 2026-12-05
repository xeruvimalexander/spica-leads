import "server-only";
import type { LeadInput } from "@/lib/leads";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export type SavedLead = {
  id: string;
  name: string;
  phone: string;
  comment: string;
  created_at: string;
};

/** Ошибка БД без текста Postgres (он может содержать персональные данные строки). */
export class LeadsRepoError extends Error {
  constructor(
    readonly operation: "count" | "insert",
    readonly code: string,
  ) {
    super(`leads ${operation} failed: ${code}`);
    this.name = "LeadsRepoError";
  }
}

export async function countRecentLeads(
  filter: { ipHash?: string; phone?: string },
  since: Date,
): Promise<number> {
  let query = createSupabaseAdminClient()
    .from("leads")
    .select("id", { count: "exact", head: true })
    .gte("created_at", since.toISOString());
  if (filter.ipHash) query = query.eq("ip_hash", filter.ipHash);
  if (filter.phone) query = query.eq("phone", filter.phone);

  const { count, error } = await query;
  if (error) throw new LeadsRepoError("count", error.code ?? "unknown");
  return count ?? 0;
}

export async function insertLead(data: LeadInput & { ip_hash: string | null }): Promise<SavedLead> {
  const { data: row, error } = await createSupabaseAdminClient()
    .from("leads")
    .insert(data)
    .select("id, name, phone, comment, created_at")
    .single();
  if (error || !row) throw new LeadsRepoError("insert", error?.code ?? "no_row");
  return row as SavedLead;
}
