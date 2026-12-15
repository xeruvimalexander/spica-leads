import { SOURCE_LABELS, STAGE_LABELS, type Source, type Stage } from "@/lib/crm";

const STAGE_STYLES: Record<Stage, string> = {
  new: "bg-frame text-white",
  contacted: "bg-frame/10 text-frame ring-1 ring-frame/30",
  diagnosis: "bg-amber/15 text-amber ring-1 ring-amber/40",
  in_repair: "bg-amber/25 text-ink ring-1 ring-amber/50",
  paid: "bg-ok/15 text-ok ring-1 ring-ok/40",
  rejected: "bg-line/60 text-muted",
};

export function StageBadge({ stage }: { stage: Stage }) {
  return (
    <span className={`inline-block whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ${STAGE_STYLES[stage]}`}>
      {STAGE_LABELS[stage]}
    </span>
  );
}

const SOURCE_STYLES: Record<Source, string> = {
  site: "bg-paper text-ink ring-1 ring-line",
  manual: "bg-tag/50 text-ink ring-1 ring-tag-edge/60",
  card: "bg-frame/10 text-frame ring-1 ring-frame/25",
  telegram: "bg-[#229ed9]/12 text-[#1b7fb0] ring-1 ring-[#229ed9]/35",
};

export function SourceBadge({ source }: { source: Source }) {
  return (
    <span className={`inline-block whitespace-nowrap rounded px-1.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide ${SOURCE_STYLES[source]}`}>
      {SOURCE_LABELS[source]}
    </span>
  );
}
