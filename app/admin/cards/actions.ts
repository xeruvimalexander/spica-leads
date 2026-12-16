"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/auth";
import { extractCard, type CardFields } from "@/lib/card-ocr";
import { validateContact, type ContactErrors } from "@/lib/crm";
import { countPdfPages, detectFileKind } from "@/lib/files";
import { CARD_PATH_RE, signCardUrl } from "@/lib/storage";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

const MAX_BYTES = 3.5 * 1024 * 1024;

// Не больше 6 распознаваний в минуту на админа (бесплатный уровень Gemini ограничен по частоте).
// Память экземпляра функции — грубая защита от случайных повторов, не от злоумышленника (админка и так за входом).
const recent = new Map<string, number[]>();
function tooFrequent(userId: string): boolean {
  const now = Date.now();
  const list = (recent.get(userId) ?? []).filter((t) => now - t < 60_000);
  if (list.length >= 6) return true;
  list.push(now);
  recent.set(userId, list);
  return false;
}

export type RecognizeState =
  | { step: "upload"; message?: string }
  | { step: "review"; cardPath: string; previewUrl: string | null; isPdf: boolean; fields: CardFields };

export async function recognizeCard(_prev: RecognizeState, formData: FormData): Promise<RecognizeState> {
  const { userId } = await requireAdmin();
  if (tooFrequent(userId)) return { step: "upload", message: "Слишком часто. Подождите минуту и попробуйте снова." };
  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) return { step: "upload", message: "Выберите фото или PDF визитки." };
  if (file.size > MAX_BYTES) return { step: "upload", message: "Файл больше 3,5 МБ. Сожмите фото или загрузите другой файл." };

  const bytes = new Uint8Array(await file.arrayBuffer());
  if (bytes.length > MAX_BYTES) return { step: "upload", message: "Файл больше 3,5 МБ." };
  const kind = detectFileKind(bytes);
  if (!kind) return { step: "upload", message: "Нужен файл JPG, PNG, WEBP или PDF." };
  if (kind.ext === "pdf" && countPdfPages(bytes) > 2) {
    return { step: "upload", message: "В PDF больше 2 страниц — это не похоже на визитку." };
  }

  const name = `${randomUUID()}.${kind.ext}`;
  const cardPath = `cards/${name}`;
  const storage = createSupabaseAdminClient().storage.from("cards");
  const up = await storage.upload(name, bytes, { contentType: kind.mime, upsert: false });
  if (up.error) {
    console.error("cards: загрузка в хранилище не удалась");
    return { step: "upload", message: "Не удалось сохранить файл. Попробуйте ещё раз." };
  }

  const result = await extractCard(bytes, kind);
  if (result.kind !== "card") {
    await storage.remove([name]);
    return {
      step: "upload",
      message:
        result.kind === "not_card"
          ? "Это не похоже на визитку. Загрузите фото или PDF визитки — ничего не сохранено."
          : "Не удалось распознать: сервис распознавания недоступен. Попробуйте через минуту — ничего не сохранено.",
    };
  }

  return { step: "review", cardPath, previewUrl: await signCardUrl(cardPath), isPdf: kind.ext === "pdf", fields: result.fields };
}

export type SaveCardState = { errors?: ContactErrors; message?: string; values?: Partial<CardFields> };

export async function saveCard(_prev: SaveCardState, formData: FormData): Promise<SaveCardState> {
  const { supabase } = await requireAdmin();
  const cardPath = formData.get("card_path");
  if (typeof cardPath !== "string" || !CARD_PATH_RE.test(cardPath)) {
    return { message: "Файл визитки не найден. Загрузите её заново." };
  }
  const name = cardPath.slice("cards/".length);
  const { data: exists } = await createSupabaseAdminClient().storage.from("cards").exists(name);
  if (!exists) return { message: "Файл визитки не найден. Загрузите её заново." };

  const get = (k: string) => (typeof formData.get(k) === "string" ? (formData.get(k) as string) : "");
  const contact = validateContact({
    name: get("name"),
    phone: get("phone"),
    company: get("company"),
    position: get("position"),
    email: get("email"),
    comment: "",
  });
  const values = { name: get("name"), phone: get("phone"), company: get("company"), position: get("position"), email: get("email") };
  if (!contact.ok) return { errors: contact.errors, values };

  const { data, error } = await supabase
    .from("leads")
    .insert({ ...contact.data, source: "card", card_path: cardPath })
    .select("id")
    .single<{ id: string }>();
  if (error || !data) {
    if (error) console.error(`cards: клиент не сохранён (${error.code})`);
    return { message: "Не удалось сохранить клиента. Попробуйте ещё раз.", values };
  }
  revalidatePath("/admin");
  redirect(`/admin/leads/${data.id}?saved=created`);
}

/** «Отмена» на экране проверки: файл удаляется, только если он ещё не привязан к клиенту. */
export async function cancelCard(formData: FormData): Promise<void> {
  await requireAdmin();
  const cardPath = formData.get("card_path");
  if (typeof cardPath === "string" && CARD_PATH_RE.test(cardPath)) {
    const admin = createSupabaseAdminClient();
    const { count } = await admin.from("leads").select("id", { count: "exact", head: true }).eq("card_path", cardPath);
    if (count === 0) await admin.storage.from("cards").remove([cardPath.slice("cards/".length)]);
  }
  redirect("/admin/cards");
}
