"use client";

import { useRef, useState, type FormEvent } from "react";
import { validateLead, type LeadErrors, type LeadField } from "@/lib/leads";

type Status =
  | { kind: "idle" }
  | { kind: "sending" }
  | { kind: "done"; name: string }
  | { kind: "error"; message: string };

const FIELDS: LeadField[] = ["name", "phone", "comment"];

function readForm(form: HTMLFormElement) {
  const fd = new FormData(form);
  return {
    name: String(fd.get("name") ?? ""),
    phone: String(fd.get("phone") ?? ""),
    comment: String(fd.get("comment") ?? ""),
    website: String(fd.get("website") ?? ""),
  };
}

export function LeadForm() {
  const formRef = useRef<HTMLFormElement>(null);
  const [errors, setErrors] = useState<LeadErrors>({});
  const [status, setStatus] = useState<Status>({ kind: "idle" });

  function focusFirstError(next: LeadErrors) {
    const first = FIELDS.find((field) => next[field]);
    if (first) formRef.current?.querySelector<HTMLElement>(`[name="${first}"]`)?.focus();
  }

  // После первой попытки отправки ошибки пересчитываются на ходу, чтобы исчезали при исправлении.
  function revalidate() {
    if (!formRef.current || Object.keys(errors).length === 0) return;
    const result = validateLead(readForm(formRef.current));
    setErrors(result.ok ? {} : result.errors);
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (status.kind === "sending") return;
    const form = event.currentTarget;
    const payload = readForm(form);

    const result = validateLead(payload);
    if (!result.ok) {
      setErrors(result.errors);
      focusFirstError(result.errors);
      return;
    }
    setErrors({});
    setStatus({ kind: "sending" });

    try {
      const res = await fetch("/api/leads", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (res.ok) {
        form.reset();
        setStatus({ kind: "done", name: result.data.name });
        return;
      }
      if (res.status === 400) {
        const body = (await res.json().catch(() => null)) as { errors?: LeadErrors } | null;
        if (body?.errors) {
          setErrors(body.errors);
          focusFirstError(body.errors);
          setStatus({ kind: "idle" });
          return;
        }
      }
      setStatus({
        kind: "error",
        message:
          res.status === 429
            ? "Слишком много заявок подряд. Подождите 10 минут и отправьте ещё раз."
            : "Заявка не отправилась из-за ошибки на сервере. Попробуйте ещё раз через минуту.",
      });
    } catch {
      setStatus({ kind: "error", message: "Нет связи с сервером. Проверьте интернет и отправьте ещё раз." });
    }
  }

  if (status.kind === "done") {
    return (
      <div role="status" className="space-y-4">
        <p className="font-display text-xl font-bold leading-snug text-ink">Заявка принята, {status.name}!</p>
        <p className="text-ink">
          Мастер перезвонит в течение 30 минут в рабочее время, назовёт цену и срок ремонта.
        </p>
        <button
          type="button"
          onClick={() => setStatus({ kind: "idle" })}
          className="rounded-md border-2 border-ink px-4 py-2 font-medium text-ink hover:bg-ink hover:text-tag"
        >
          Отправить ещё одну заявку
        </button>
      </div>
    );
  }

  const sending = status.kind === "sending";

  return (
    <form ref={formRef} onSubmit={onSubmit} onChange={revalidate} noValidate className="space-y-4">
      <Field id="lead-name" label="Как к вам обращаться" error={errors.name}>
        <input
          id="lead-name"
          name="name"
          type="text"
          autoComplete="name"
          maxLength={80}
          required
          aria-invalid={Boolean(errors.name)}
          aria-describedby={errors.name ? "lead-name-error" : undefined}
          className={inputClass(errors.name)}
        />
      </Field>

      <Field id="lead-phone" label="Телефон" hint="Например, +373 69 123 456" error={errors.phone}>
        <input
          id="lead-phone"
          name="phone"
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          maxLength={25}
          required
          aria-invalid={Boolean(errors.phone)}
          aria-describedby={errors.phone ? "lead-phone-error" : "lead-phone-hint"}
          className={inputClass(errors.phone)}
        />
      </Field>

      <Field id="lead-comment" label="Что случилось с велосипедом" error={errors.comment}>
        <textarea
          id="lead-comment"
          name="comment"
          rows={4}
          maxLength={1000}
          required
          aria-invalid={Boolean(errors.comment)}
          aria-describedby={errors.comment ? "lead-comment-error" : undefined}
          className={`${inputClass(errors.comment)} resize-y`}
        />
      </Field>

      {/* Ловушка для ботов: люди это поле не видят и не заполняют. */}
      <div aria-hidden="true" className="absolute -left-[9999px] h-px w-px overflow-hidden">
        <label htmlFor="lead-website">Сайт</label>
        <input id="lead-website" name="website" type="text" tabIndex={-1} autoComplete="off" />
      </div>

      {status.kind === "error" && (
        <p role="alert" className="rounded-md bg-signal/10 px-3 py-2 text-sm font-medium text-signal">
          {status.message}
        </p>
      )}

      <button
        type="submit"
        disabled={sending}
        className="w-full rounded-md bg-frame px-5 py-3.5 font-display text-base font-medium text-white transition-colors hover:bg-frame-dark disabled:cursor-wait disabled:opacity-70"
      >
        {sending ? "Отправляем…" : "Отправить заявку"}
      </button>
      <p className="text-xs leading-relaxed text-ink/70">
        Телефон нужен только для звонка мастера. Мы не передаём его третьим лицам.
      </p>
    </form>
  );
}

function inputClass(error?: string) {
  return [
    "block w-full rounded-md border-2 bg-white/80 px-3 py-2.5 text-base text-ink placeholder:text-muted",
    error ? "border-signal" : "border-tag-edge focus:border-frame",
  ].join(" ");
}

function Field({
  id,
  label,
  hint,
  error,
  children,
}: {
  id: string;
  label: string;
  hint?: string;
  error?: string;
  children: React.ReactNode;
}) {
  return (
    <div>
      <label htmlFor={id} className="mb-1 block font-medium text-ink">
        {label}
      </label>
      {children}
      {error ? (
        <p id={`${id}-error`} className="mt-1 text-sm font-medium text-signal">
          {error}
        </p>
      ) : hint ? (
        <p id={`${id}-hint`} className="mt-1 text-sm text-ink/70">
          {hint}
        </p>
      ) : null}
    </div>
  );
}
