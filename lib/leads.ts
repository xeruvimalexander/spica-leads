import { z } from "zod";

// Общие правила заявки: используются и в браузере (форма), и на сервере (API).
// Здесь не должно быть ничего серверного (env, секреты).

export const LEAD_STATUSES = ["new", "in_progress", "closed"] as const;
export type LeadStatus = (typeof LEAD_STATUSES)[number];

export const STATUS_LABELS: Record<LeadStatus, string> = {
  new: "Новая",
  in_progress: "В работе",
  closed: "Закрыта",
};

export function isLeadStatus(value: unknown): value is LeadStatus {
  return typeof value === "string" && (LEAD_STATUSES as readonly string[]).includes(value);
}

export function normalizePhone(raw: string): string {
  // \p{Cf} — невидимые символы направления текста (их добавляют контакты iPhone), \p{Pd} — любые дефисы и тире.
  return raw.replace(/[\s\p{Cf}\p{Pd}().]/gu, "");
}

const PHONE_RE = /^\+?\d{7,15}$/;

export const leadInputSchema = z.object({
  name: z
    .string({ error: "Укажите имя" })
    .trim()
    .min(1, "Укажите имя")
    .min(2, "Имя — минимум 2 символа")
    .max(80, "Имя — не длиннее 80 символов")
    .regex(/\p{L}/u, "Имя должно содержать буквы"),
  phone: z
    .string({ error: "Укажите телефон" })
    .transform(normalizePhone)
    .pipe(
      z
        .string()
        .min(1, "Укажите телефон")
        .regex(PHONE_RE, "Телефон: от 7 до 15 цифр, можно с + в начале"),
    ),
  comment: z
    .string({ error: "Опишите, что случилось с велосипедом" })
    .trim()
    .min(1, "Опишите, что случилось с велосипедом")
    .min(3, "Комментарий — минимум 3 символа")
    .max(1000, "Комментарий — не длиннее 1000 символов"),
});

export type LeadInput = z.output<typeof leadInputSchema>;
export type LeadField = keyof LeadInput;
export type LeadErrors = Partial<Record<LeadField, string>>;

export function validateLead(
  input: unknown,
): { ok: true; data: LeadInput } | { ok: false; errors: LeadErrors } {
  const source = typeof input === "object" && input !== null ? input : {};
  const parsed = leadInputSchema.safeParse(source);
  if (parsed.success) return { ok: true, data: parsed.data };

  const errors: LeadErrors = {};
  for (const issue of parsed.error.issues) {
    const field = issue.path[0] as LeadField;
    if (!errors[field]) errors[field] = issue.message;
  }
  return { ok: false, errors };
}

/** Значение ?status= из адреса → статус для фильтра или null («все»). */
export function parseStatusFilter(value: string | string[] | undefined): LeadStatus | null {
  const first = Array.isArray(value) ? value[0] : value;
  return isLeadStatus(first) ? first : null;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(value: unknown): value is string {
  return typeof value === "string" && UUID_RE.test(value);
}
