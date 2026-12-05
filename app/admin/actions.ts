"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/auth";
import { isLeadStatus, isUuid } from "@/lib/leads";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function updateLeadStatus(formData: FormData): Promise<void> {
  const id = formData.get("id");
  const status = formData.get("status");
  if (!isUuid(id)) redirect("/admin");

  const { supabase } = await requireAdmin();
  if (!isLeadStatus(status)) redirect(`/admin/leads/${id}?e=status`);

  const { data, error } = await supabase.from("leads").update({ status }).eq("id", id).select("id");
  if (error || !data || data.length === 0) {
    if (error) console.error(`admin: смена статуса не удалась (${error.code})`);
    redirect(`/admin/leads/${id}?e=save`);
  }

  revalidatePath("/admin");
  redirect(`/admin/leads/${id}?saved=1`);
}

export async function signOut(): Promise<void> {
  const supabase = await createSupabaseServerClient();
  await supabase.auth.signOut();
  redirect("/admin/login");
}
