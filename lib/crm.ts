import { z } from "zod";
import { leadInputSchema } from "@/lib/leads";

// Воронка CRM: общие для браузера и сервера правила. Ничего серверного.

export const STAGES = ["new", "contacted", "diagnosis", "in_repair", "paid", "rejected"] as const;
export type Stage = (typeof STAGES)[number];

export const STAGE_LABELS: Record<Stage, string> = {
  new: "Новая",
  contacted: "Связались",
  diagnosis: "Диагностика",
  in_repair: "В ремонте",
  paid: "Оплачено",
  rejected: "Отказ",
};

export function isStage(value: unknown): value is Stage {
  return typeof value === "string" && (STAGES as readonly string[]).includes(value);
}

export const SOURCES = ["site", "manual", "card", "telegram"] as const;
export type Source = (typeof SOURCES)[number];

export const SOURCE_LABELS: Record<Source, string> = {
  site: "Сайт",
  manual: "Вручную",
  card: "Визитка",
  telegram: "Telegram",
};

export function isSource(value: unknown): value is Source {
  return typeof value === "string" && (SOURCES as readonly string[]).includes(value);
}

// Пустая строка → null; иначе обрезанная строка с ограничением длины.
const optionalText = (max: number, label: string) =>
  z
    .string()
    .optional()
    .transform((v) => (v ?? "").trim())
    .pipe(z.string().max(max, `${label} — не длиннее ${max} символов`))
    .transform((v) => (v === "" ? null : v));

const EMAIL_RE = /^[^@\s<>"'()]+@[^@\s<>"'()]+\.[^@\s<>"'()]+$/;

export const contactSchema = z.object({
  name: leadInputSchema.shape.name,
  phone: leadInputSchema.shape.phone,
  company: optionalText(200, "Компания"),
  position: optionalText(200, "Должность"),
  email: z
    .string()
    .optional()
    .transform((v) => (v ?? "").trim())
    .pipe(
      z
        .string()
        .max(200, "Почта — не длиннее 200 символов")
        .refine((v) => v === "" || EMAIL_RE.test(v), "Почта выглядит неправильно"),
    )
    .transform((v) => (v === "" ? null : v)),
  comment: z
    .string()
    .optional()
    .transform((v) => (v ?? "").trim())
    .pipe(z.string().max(1000, "Комментарий — не длиннее 1000 символов")),
});

export type ContactInput = z.output<typeof contactSchema>;
export type ContactField = keyof ContactInput;
export type ContactErrors = Partial<Record<ContactField, string>>;

export function validateContact(
  input: unknown,
): { ok: true; data: ContactInput } | { ok: false; errors: ContactErrors } {
  const src = typeof input === "object" && input !== null ? input : {};
  const parsed = contactSchema.safeParse(src);
  if (parsed.success) return { ok: true, data: parsed.data };
  const errors: ContactErrors = {};
  for (const issue of parsed.error.issues) {
    const field = issue.path[0] as ContactField;
    if (!errors[field]) errors[field] = issue.message;
  }
  return { ok: false, errors };
}

export function validateNotes(value: unknown): { ok: true; notes: string } | { ok: false } {
  if (typeof value !== "string") return { ok: false };
  const notes = value.trim();
  return notes.length <= 5000 ? { ok: true, notes } : { ok: false };
}
