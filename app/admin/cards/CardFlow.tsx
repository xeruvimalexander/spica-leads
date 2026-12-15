"use client";

import { useActionState, useState, useTransition } from "react";
import { cancelCard, recognizeCard, saveCard, type RecognizeState, type SaveCardState } from "@/app/admin/cards/actions";
import { Field } from "@/components/admin/Field";
import { shrinkImage } from "@/lib/client-image";

export function CardFlow() {
  const [state, recognize, recognizing] = useActionState<RecognizeState, FormData>(recognizeCard, { step: "upload" });
  const [, startTransition] = useTransition();
  const [preparing, setPreparing] = useState(false);
  const busy = recognizing || preparing;

  if (state.step === "review") return <Review state={state} />;

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const input = e.currentTarget.elements.namedItem("file") as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    setPreparing(true);
    const prepared = await shrinkImage(file, 1600);
    setPreparing(false);
    const fd = new FormData();
    fd.set("file", prepared);
    startTransition(() => recognize(fd));
  }

  return (
    <form onSubmit={onSubmit} className="mt-6 rounded-lg bg-white p-5 ring-1 ring-line">
      <label htmlFor="card-file" className="font-medium text-ink">
        Фото или PDF визитки
      </label>
      <input
        id="card-file"
        name="file"
        type="file"
        required
        accept="image/jpeg,image/png,image/webp,application/pdf"
        className="mt-2 block w-full rounded-md border border-dashed border-line bg-paper px-3 py-6 text-sm text-ink file:mr-3 file:rounded file:border-0 file:bg-frame file:px-3 file:py-1.5 file:font-semibold file:text-white"
      />
      <p className="mt-2 text-xs text-muted">JPG, PNG, WEBP или PDF до 3,5 МБ. Фото уменьшается в браузере перед отправкой.</p>
      {state.message && (
        <p role="alert" className="mt-3 rounded-md bg-signal/10 px-3 py-2 text-sm font-medium text-signal">
          {state.message}
        </p>
      )}
      <button type="submit" disabled={busy} className="mt-4 rounded-md bg-frame px-5 py-2.5 font-semibold text-white hover:bg-frame-dark disabled:opacity-60">
        {busy ? "Распознаю… (до 20 секунд)" : "Распознать"}
      </button>
    </form>
  );
}

function Review({ state }: { state: Extract<RecognizeState, { step: "review" }> }) {
  const [saved, save, saving] = useActionState<SaveCardState, FormData>(saveCard, {});
  const e = saved.errors ?? {};
  const f = { ...state.fields, ...saved.values };
  return (
    <div className="mt-6 grid gap-6 md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
      <figure className="rounded-lg bg-white p-3 ring-1 ring-line">
        {state.previewUrl ? (
          state.isPdf ? (
            <a href={state.previewUrl} target="_blank" rel="noopener noreferrer" className="text-frame underline underline-offset-4">
              Открыть PDF визитки
            </a>
          ) : (
            // eslint-disable-next-line @next/next/no-img-element -- подписанная ссылка на приватный файл
            <img src={state.previewUrl} alt="Загруженная визитка" className="w-full rounded" />
          )
        ) : (
          <span className="text-sm text-muted">Превью недоступно</span>
        )}
        <figcaption className="mt-2 text-xs text-muted">Оригинал сохранится в карточке клиента.</figcaption>
      </figure>

      <div>
        <p className="rounded-md bg-ok/10 px-3 py-2 text-sm font-medium text-ok">Распознано. Проверьте и исправьте поля перед сохранением.</p>
        <form action={save} noValidate className="mt-4 grid gap-4 rounded-lg bg-white p-5 ring-1 ring-line">
          <input type="hidden" name="card_path" value={state.cardPath} />
          <Field name="name" label="Имя" required defaultValue={f.name} error={e.name} maxLength={80} />
          <Field name="phone" label="Телефон" required type="tel" defaultValue={f.phone} error={e.phone} maxLength={40} />
          <Field name="company" label="Компания" defaultValue={f.company} error={e.company} maxLength={200} />
          <Field name="position" label="Должность" defaultValue={f.position} error={e.position} maxLength={200} />
          <Field name="email" label="Почта" type="email" defaultValue={f.email} error={e.email} maxLength={200} />
          {saved.message && (
            <p role="alert" className="text-sm font-medium text-signal">
              {saved.message}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <button type="submit" disabled={saving} className="rounded-md bg-frame px-5 py-2.5 font-semibold text-white hover:bg-frame-dark disabled:opacity-60">
              {saving ? "Сохраняю…" : "Сохранить в CRM"}
            </button>
            <button type="submit" formAction={cancelCard} formNoValidate className="rounded-md px-4 py-2.5 font-medium text-ink ring-1 ring-line hover:ring-ink/40">
              Отмена
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
