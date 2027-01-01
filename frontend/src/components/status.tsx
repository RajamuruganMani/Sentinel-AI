import type { IncidentStatus, Severity } from "@/lib/types";

export function SeverityBadge({ severity }: { severity: Severity }) {
  const colors = {
    P1: "border-red-500/30 bg-red-500/10 text-red-300",
    P2: "border-orange-500/30 bg-orange-500/10 text-orange-300",
    P3: "border-amber-500/30 bg-amber-500/10 text-amber-200",
    P4: "border-slate-600 bg-slate-700/40 text-slate-300",
  };
  return <span className={`inline-flex rounded border px-2 py-0.5 text-xs font-semibold ${colors[severity]}`}>{severity}</span>;
}

export function StatusBadge({ status }: { status: IncidentStatus | string }) {
  const colors: Record<string, string> = {
    OPEN: "border-blue-500/30 bg-blue-500/10 text-blue-300",
    INVESTIGATING: "border-violet-500/30 bg-violet-500/10 text-violet-300",
    REVIEW_REQUIRED: "border-amber-500/30 bg-amber-500/10 text-amber-200",
    MITIGATING: "border-orange-500/30 bg-orange-500/10 text-orange-300",
    RESOLVED: "border-emerald-500/30 bg-emerald-500/10 text-emerald-300",
  };
  return (
    <span className={`inline-flex rounded border px-2 py-0.5 text-xs ${colors[status] ?? "border-slate-600 bg-slate-700/40 text-slate-300"}`}>
      {status.replaceAll("_", " ")}
    </span>
  );
}
