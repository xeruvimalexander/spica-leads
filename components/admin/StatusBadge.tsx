import { STATUS_LABELS, type LeadStatus } from "@/lib/leads";

const STYLES: Record<LeadStatus, string> = {
  new: "bg-frame text-white",
  in_progress: "bg-amber/15 text-amber ring-1 ring-amber/40",
  closed: "bg-line/60 text-muted",
};

export function StatusBadge({ status }: { status: LeadStatus }) {
  return (
    <span className={`inline-block whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ${STYLES[status]}`}>
      {STATUS_LABELS[status]}
    </span>
  );
}
