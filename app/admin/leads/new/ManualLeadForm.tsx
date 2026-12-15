"use client";

import { useActionState } from "react";
import { createManualLead, type ManualLeadState } from "@/app/admin/actions";
import { Field } from "@/components/admin/Field";

export function ManualLeadForm() {
  const [state, action, pending] = useActionState<ManualLeadState, FormData>(createManualLead, {});
  const v = state.values ?? {};
  const e = state.errors ?? {};
  return (
    <form action={action} noValidate className="mt-6 grid gap-4 rounded-lg bg-white p-5 ring-1 ring-line sm:grid-cols-2">
      <Field name="name" label="Имя" required defaultValue={v.name} error={e.name} maxLength={80} />
      <Field name="phone" label="Телефон" required type="tel" defaultValue={v.phone} error={e.phone} maxLength={40} />
      <Field name="company" label="Компания" defaultValue={v.company} error={e.company} maxLength={200} />
      <Field name="position" label="Должность" defaultValue={v.position} error={e.position} maxLength={200} />
      <div className="sm:col-span-2">
        <Field name="email" label="Почта" type="email" defaultValue={v.email} error={e.email} maxLength={200} />
      </div>
      <div className="sm:col-span-2">
        <Field name="comment" label="Что с велосипедом" multiline defaultValue={v.comment} error={e.comment} maxLength={1000} />
      </div>
      <div className="sm:col-span-2">
        <Field name="notes" label="Заметки" multiline defaultValue={v.notes} error={e.notes} maxLength={5000} />
      </div>
      {state.message && (
        <p role="alert" className="text-sm font-medium text-signal sm:col-span-2">
          {state.message}
        </p>
      )}
      <div className="sm:col-span-2">
        <button type="submit" disabled={pending} className="rounded-md bg-frame px-5 py-2.5 font-semibold text-white hover:bg-frame-dark disabled:opacity-60">
          {pending ? "Сохраняю…" : "Добавить в воронку"}
        </button>
        <p className="mt-2 text-xs text-muted">Источник — «Вручную», этап — «Новая».</p>
      </div>
    </form>
  );
}
