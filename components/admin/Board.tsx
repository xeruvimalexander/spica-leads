"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { moveStageInline } from "@/app/admin/actions";
import { SourceBadge } from "@/components/admin/Badges";
import { STAGES, STAGE_LABELS, type Source, type Stage } from "@/lib/crm";

export type BoardLead = {
  id: string;
  name: string;
  phone: string;
  source: Source;
  stage: Stage;
  createdLabel: string;
};

const COLUMN_TOP: Record<Stage, string> = {
  new: "border-t-frame",
  contacted: "border-t-frame/50",
  diagnosis: "border-t-amber",
  in_repair: "border-t-amber/60",
  paid: "border-t-ok",
  rejected: "border-t-line",
};

export function Board({ initial }: { initial: BoardLead[] }) {
  const router = useRouter();
  const [leads, setLeads] = useState(initial);
  const [dragId, setDragId] = useState<string | null>(null);
  const [overStage, setOverStage] = useState<Stage | null>(null);
  const [error, setError] = useState("");
  const [, startTransition] = useTransition();

  // Новые данные с сервера (после router.refresh) заменяют локальные.
  const [seen, setSeen] = useState(initial);
  if (seen !== initial) {
    setSeen(initial);
    setLeads(initial);
  }

  function move(id: string, stage: Stage) {
    const before = leads;
    const lead = before.find((l) => l.id === id);
    if (!lead || lead.stage === stage) return;
    setError("");
    setLeads(before.map((l) => (l.id === id ? { ...l, stage } : l)));
    startTransition(async () => {
      const res = await moveStageInline(id, stage);
      if (!res.ok) {
        setLeads(before);
        setError("Не удалось переместить карточку. Обновите страницу.");
      } else {
        router.refresh();
      }
    });
  }

  return (
    <>
      {error && (
        <p role="alert" className="mb-3 rounded-md bg-signal/10 px-4 py-2 text-sm font-medium text-signal">
          {error}
        </p>
      )}
      <div className="-mx-4 overflow-x-auto px-4 pb-4 sm:-mx-6 sm:px-6">
        <div className="grid min-w-[1080px] grid-cols-6 gap-3">
          {STAGES.map((stage) => {
            const items = leads.filter((l) => l.stage === stage);
            return (
              <section
                key={stage}
                aria-label={STAGE_LABELS[stage]}
                onDragOver={(e) => {
                  e.preventDefault();
                  setOverStage(stage);
                }}
                onDragLeave={() => setOverStage((s) => (s === stage ? null : s))}
                onDrop={(e) => {
                  e.preventDefault();
                  setOverStage(null);
                  if (dragId) move(dragId, stage);
                  setDragId(null);
                }}
                className={`flex min-h-[60vh] flex-col rounded-lg border-t-4 bg-white/70 ring-1 ring-line transition-colors ${COLUMN_TOP[stage]} ${
                  overStage === stage ? "bg-frame/5 ring-frame/50" : ""
                }`}
              >
                <h2 className="flex items-baseline justify-between px-3 pt-2.5 pb-2 text-sm font-semibold text-ink">
                  {STAGE_LABELS[stage]}
                  <span className="tabular-nums text-muted">{items.length}</span>
                </h2>
                <ul className="flex flex-1 flex-col gap-2 px-2 pb-2">
                  {items.map((lead) => (
                    <li
                      key={lead.id}
                      draggable
                      onDragStart={(e) => {
                        setDragId(lead.id);
                        e.dataTransfer.effectAllowed = "move";
                      }}
                      onDragEnd={() => setDragId(null)}
                      className={`cursor-grab rounded-md bg-white p-2.5 shadow-sm ring-1 ring-line active:cursor-grabbing ${
                        dragId === lead.id ? "opacity-50" : ""
                      }`}
                    >
                      <Link href={`/admin/leads/${lead.id}`} className="block font-semibold leading-snug text-ink hover:text-frame">
                        {lead.name}
                      </Link>
                      <p className="mt-0.5 text-sm tabular-nums text-muted">{lead.phone}</p>
                      <div className="mt-2 flex items-center justify-between gap-2">
                        <SourceBadge source={lead.source} />
                        <span className="text-[11px] tabular-nums text-muted">{lead.createdLabel}</span>
                      </div>
                      <label className="mt-2 block">
                        <span className="sr-only">Перенести «{lead.name}» на этап</span>
                        <select
                          value={lead.stage}
                          onChange={(e) => move(lead.id, e.target.value as Stage)}
                          className="w-full rounded border border-line bg-paper px-1.5 py-1 text-xs text-ink"
                        >
                          {STAGES.map((s) => (
                            <option key={s} value={s}>
                              {s === lead.stage ? `Этап: ${STAGE_LABELS[s]}` : `→ ${STAGE_LABELS[s]}`}
                            </option>
                          ))}
                        </select>
                      </label>
                    </li>
                  ))}
                  {items.length === 0 && <li className="px-1 py-3 text-center text-xs text-muted">Перетащите сюда</li>}
                </ul>
              </section>
            );
          })}
        </div>
      </div>
    </>
  );
}
