"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/auth";
import { isStage, validateContact, validateNotes, type ContactErrors } from "@/lib/crm";
import { isUuid } from "@/lib/leads";
import { createSupabaseServerClient } from "@/lib/supabase/server";

// Каждое действие: проверка формы → requireAdmin() → запись через сессию админа (RLS + column grants).

export async function moveLeadStage(formData: FormData): Promise<void> {
  const id = formData.get("id");
  const stage = formData.get("stage");
  if (!isUuid(id)) redirect("/admin");

  const { supabase } = await requireAdmin();
  if (!isStage(stage)) redirect(`/admin/leads/${id}?e=stage`);

  const { data, error } = await supabase.from("leads").update({ stage }).eq("id", id).select("id");
  if (error || !data || data.length === 0) {
    if (error) console.error(`admin: смена этапа не удалась (${error.code})`);
    redirect(`/admin/leads/${id}?e=save`);
  }
  revalidatePath("/admin");
  redirect(`/admin/leads/${id}?saved=stage`);
}

/** Для перетаскивания на доске: без редиректа, ответ {ok}. */
export async function moveStageInline(id: unknown, stage: unknown): Promise<{ ok: boolean }> {
  if (!isUuid(id) || !isStage(stage)) return { ok: false };
  const { supabase } = await requireAdmin();
  const { data, error } = await supabase.from("leads").update({ stage }).eq("id", id).select("id");
  if (error || !data || data.length === 0) {
    if (error) console.error(`admin: смена этапа не удалась (${error.code})`);
    return { ok: false };
  }
  revalidatePath("/admin");
  return { ok: true };
}

export async function saveNotes(formData: FormData): Promise<void> {
  const id = formData.get("id");
  if (!isUuid(id)) redirect("/admin");
  const { supabase } = await requireAdmin();

  const notes = validateNotes(formData.get("notes"));
  if (!notes.ok) redirect(`/admin/leads/${id}?e=notes`);

  const { data, error } = await supabase.from("leads").update({ notes: notes.notes }).eq("id", id).select("id");
  if (error || !data || data.length === 0) {
    if (error) console.error(`admin: заметки не сохранены (${error.code})`);
    redirect(`/admin/leads/${id}?e=save`);
  }
  redirect(`/admin/leads/${id}?saved=notes`);
}

export type ManualLeadState = { errors?: ContactErrors & { notes?: string }; message?: string; values?: Record<string, string> };

const str = (fd: FormData, key: string) => {
  const v = fd.get(key);
  return typeof v === "string" ? v : "";
};

export async function createManualLead(_prev: ManualLeadState, formData: FormData): Promise<ManualLeadState> {
  const { supabase } = await requireAdmin();
  const values = Object.fromEntries(
    ["name", "phone", "company", "position", "email", "comment", "notes"].map((k) => [k, str(formData, k)]),
  );

  const contact = validateContact(values);
  const notes = validateNotes(values.notes);
  if (!contact.ok || !notes.ok) {
    return {
      values,
      errors: { ...(contact.ok ? {} : contact.errors), ...(notes.ok ? {} : { notes: "Заметки — не длиннее 5000 символов" }) },
    };
  }

  const { data, error } = await supabase
    .from("leads")
    .insert({ ...contact.data, notes: notes.notes, source: "manual" })
    .select("id")
    .single<{ id: string }>();
  if (error || !data) {
    if (error) console.error(`admin: ручной клиент не сохранён (${error.code})`);
    return { values, message: "Не удалось сохранить. Попробуйте ещё раз." };
  }
  revalidatePath("/admin");
  redirect(`/admin/leads/${data.id}?saved=created`);
}

export async function signOut(): Promise<void> {
  const supabase = await createSupabaseServerClient();
  await supabase.auth.signOut();
  redirect("/admin/login");
}
