"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState } from "react";
import { AppShell } from "@/components/app-shell";
import { EmptyState, ErrorState, LoadingState } from "@/components/data-state";
import { SeverityBadge, StatusBadge } from "@/components/status";
import { ApiError, createIdempotencyKey } from "@/lib/api";
import { dataApi as localApi } from "@/lib/data";
import { useAuth } from "@/lib/auth";
import { formatUtc } from "@/lib/time";
import { ChevronDown, CircleDot, Pencil, RotateCcw, CheckCircle2, MessageSquare } from "lucide-react";

export function validateLifecycleReason(reason: string): string | null {
  const trimmed = reason.trim();
  if (!trimmed) return "A reason is required.";
  if (trimmed.length > 1000) return "The reason cannot exceed 1000 characters.";
  return null;
}

export function TimelineSummary({ event }: { event: import("@/lib/types").IncidentEvent }) {
  const payload = event.payload;
  const oldStatus = typeof payload.old_status === "string" ? payload.old_status : null;
  const status = typeof payload.status === "string" ? payload.status : null;
  const resolutionReason = typeof payload.resolution_reason === "string" ? payload.resolution_reason : null;
  const reopenReason = typeof payload.reopen_reason === "string" ? payload.reopen_reason : null;
  const title = typeof payload.title === "string" ? payload.title : null;
  const severity = typeof payload.severity === "string" ? payload.severity : null;
  const text = typeof payload.text === "string" ? payload.text : null;

  let label = "Incident event";
  let detail: React.ReactNode = null;
  let Icon = CircleDot;

  switch (event.event_type) {
    case "created":
      label = "Incident created";
      detail = title ? `Title: ${title}` : null;
      break;
    case "modified":
      label = "Incident modified";
      detail = (
        <div className="space-y-1">
          {title && <div>Title: {title}</div>}
          {severity && <div>Severity: {severity}</div>}
          {status && <div>Status: {status}</div>}
        </div>
      );
      Icon = Pencil;
      break;
    case "severity_changed":
      label = "Severity changed";
      detail = severity ? `Severity: ${severity}` : null;
      Icon = CircleDot;
      break;
    case "state_changed":
      label = "Status changed";
      detail = oldStatus && status ? `${oldStatus} -> ${status}` : status ? `Status: ${status}` : null;
      break;
    case "resolved":
      label = "Incident resolved";
      detail = resolutionReason ? `Reason: ${resolutionReason}` : "Resolution reason not recorded";
      Icon = CheckCircle2;
      break;
    case "reopened":
      label = "Incident reopened";
      detail = reopenReason ? `Reason: ${reopenReason}` : "Reopening reason not recorded";
      Icon = RotateCcw;
      break;
    case "annotation":
      label = "Annotation added";
      detail = text ? `Text: ${text}` : null;
      Icon = MessageSquare;
      break;
  }

  return (
    <details className="group">
      <summary className="cursor-pointer list-none">
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 items-start gap-2">
            <Icon size={15} className="mt-0.5 shrink-0 text-blue-400" />
            <div className="min-w-0">
              <div className="text-sm font-medium">{label}</div>
              {detail && <div className="mt-1 break-words text-xs text-slate-400">{detail}</div>}
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <time className="text-xs text-slate-500">{formatUtc(event.occurred_at)}</time>
            <ChevronDown size={14} className="text-slate-500 transition-transform group-open:rotate-180" />
          </div>
        </div>
      </summary>
      <div className="mt-3 rounded-md border border-slate-800 bg-[#080d17] p-3">
        <div className="text-xs font-medium text-slate-400">Raw details</div>
        <pre className="mt-2 max-h-64 max-w-full overflow-auto whitespace-pre-wrap break-words text-xs text-slate-500">{JSON.stringify(event.payload, null, 2)}</pre>
      </div>
    </details>
  );
}

function IncidentDetailContent() {
  const searchParams = useSearchParams();
  const id = searchParams.get("id");
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [annotation, setAnnotation] = useState("");
  const [actionError, setActionError] = useState("");
  const [lifecycleDialog, setLifecycleDialog] = useState<"RESOLVED" | "OPEN" | null>(null);
  const [lifecycleReason, setLifecycleReason] = useState("");
  const [lifecycleDialogError, setLifecycleDialogError] = useState("");
  const lifecycleCloseRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (lifecycleDialog) lifecycleCloseRef.current?.focus();
  }, [lifecycleDialog]);

  const query = useQuery({
    queryKey: ["incident", id],
    queryFn: () => localApi.incident(id ?? ""),
    enabled: Boolean(id),
  });
  const relatedLogs = useQuery({
    queryKey: ["logs", "incident", id, query.data?.service_id],
    queryFn: () => localApi.logs({
      service_id: query.data?.service_id ?? "",
      ...(query.data?.window_start ? { from: query.data.window_start } : {}),
      ...(query.data?.window_end ? { to: query.data.window_end } : {}),
      limit: "50",
    }),
    enabled: Boolean(query.data?.service_id),
  });

  const update = useMutation({
    mutationFn: (payload: Record<string, unknown>) => localApi.updateIncident(id ?? "", payload),
    onSuccess: async () => {
      setActionError("");
      setLifecycleDialog(null);
      setLifecycleReason("");
      setLifecycleDialogError("");
      await queryClient.invalidateQueries({ queryKey: ["incident", id] });
    },
    onError: async (error) => {
      setActionError(error instanceof ApiError ? error.message : "The incident could not be updated.");
      if (lifecycleDialog) setLifecycleDialogError(error instanceof ApiError ? error.message : "The lifecycle change could not be applied.");
      if (error instanceof ApiError && error.status === 409) await queryClient.invalidateQueries({ queryKey: ["incident", id] });
    },
  });
  const annotate = useMutation({
    mutationFn: () => localApi.annotateIncident(id ?? "", annotation, createIdempotencyKey("annotation")),
    onSuccess: async () => {
      setAnnotation("");
      setActionError("");
      await queryClient.invalidateQueries({ queryKey: ["incident", id] });
    },
    onError: (error) => setActionError(error instanceof ApiError ? error.message : "Annotation could not be added."),
  });

  if (!id) return <AppShell><ErrorState message="Missing incident id." /></AppShell>;

  return (
    <AppShell>
      {query.isLoading ? <LoadingState /> : query.isError ? <ErrorState message={query.error instanceof Error ? query.error.message : "Incident unavailable."} /> : query.data && (
        <>
          <div className="mb-5 flex flex-wrap items-start justify-between gap-4">
            <div><div className="mb-2 flex items-center gap-2"><SeverityBadge severity={query.data.severity} /><StatusBadge status={query.data.status} /></div><h1 className="text-2xl font-semibold">{query.data.title}</h1><p className="mt-1 text-sm text-slate-500">{query.data.service_slug} · {query.data.environment} · opened {formatUtc(query.data.opened_at)}</p></div>
            {user && user.role !== "VIEWER" && <div className="flex gap-2">
              {query.data.status === "RESOLVED" ? <button type="button" onClick={() => { setLifecycleReason(""); setLifecycleDialogError(""); setLifecycleDialog("OPEN"); }} className="h-9 rounded-md border border-slate-700 px-3 text-xs">Reopen</button> :
                <select aria-label="Valid lifecycle transition" defaultValue="" onChange={(event) => {
                  const status = event.target.value;
                  if (!status) return;
                  if (status === "RESOLVED") {
                    setLifecycleReason("");
                    setLifecycleDialogError("");
                    setLifecycleDialog("RESOLVED");
                    event.target.value = "";
                  }
                  else update.mutate({ version: query.data?.version, status });
                }} className="h-9 rounded-md border border-slate-700 bg-[#0b111d] px-3 text-xs"><option value="" disabled>Transition...</option>{query.data.status === "OPEN" && <option value="INVESTIGATING">Investigating</option>}<option value="REVIEW_REQUIRED" disabled={query.data.status !== "INVESTIGATING"}>Review required</option><option value="MITIGATING" disabled={query.data.status !== "REVIEW_REQUIRED"}>Mitigating</option><option value="RESOLVED" disabled={query.data.status !== "MITIGATING"}>Resolved</option></select>}
            </div>}
          </div>
          {actionError && <div className="mb-4 rounded border border-amber-500/20 bg-amber-500/5 px-3 py-2 text-sm text-amber-200" role="alert">{actionError}</div>}
          <div className="grid gap-5 xl:grid-cols-[1fr_340px]">
            <div className="space-y-5">
              <section className="rounded-lg border border-slate-800 bg-[#0b111d] p-5"><h2 className="text-sm font-semibold">Description</h2><p className="mt-3 whitespace-pre-wrap text-sm leading-6 text-slate-300">{query.data.description || "No description provided."}</p></section>
              <section className="rounded-lg border border-slate-800 bg-[#0b111d]">
                <div className="border-b border-slate-800 px-5 py-4"><h2 className="text-sm font-semibold">Timeline</h2></div>
                {!query.data.events?.length ? <div className="p-5"><EmptyState label="No timeline events." /></div> :
                  <div className="divide-y divide-slate-800/80 lg:max-h-[32rem] lg:overflow-y-auto">{query.data.events.map((event) => <div key={event.id} className="px-5 py-3"><TimelineSummary event={event} /></div>)}</div>}
              </section>
              <section className="rounded-lg border border-slate-800 bg-[#0b111d]">
                <div className="border-b border-slate-800 px-5 py-4"><h2 className="text-sm font-semibold">Related logs</h2><p className="mt-1 text-xs text-slate-500">Scoped by service and the incident evidence window</p></div>
                {relatedLogs.isLoading ? <LoadingState /> : relatedLogs.isError ? <ErrorState message="Related logs unavailable." /> : !relatedLogs.data?.items.length ? <div className="p-5"><EmptyState label="No matching log events." /></div> :
                  <div className="divide-y divide-slate-800/80 lg:max-h-[28rem] lg:overflow-y-auto">{relatedLogs.data.items.slice(0, 20).map((log) => <div key={log.id} className="px-5 py-3"><div className="flex justify-between gap-3"><span className="text-xs font-semibold">{log.level}</span><span className="shrink-0 text-xs text-slate-500">{formatUtc(log.timestamp)}</span></div><pre className="mt-1 max-w-full whitespace-pre-wrap break-words text-xs text-slate-400">{log.message_redacted}</pre></div>)}</div>}
              </section>
            </div>
            <aside className="space-y-5">
              <section className="rounded-lg border border-slate-800 bg-[#0b111d] p-5">
                <h2 className="text-sm font-semibold">Details</h2>
                <dl className="mt-4 space-y-3 text-xs"><div className="flex justify-between gap-3"><dt className="text-slate-500">Origin</dt><dd>{query.data.origin}</dd></div><div className="flex justify-between gap-3"><dt className="text-slate-500">Version</dt><dd>{query.data.version}</dd></div><div className="flex justify-between gap-3"><dt className="text-slate-500">Resolved</dt><dd>{formatUtc(query.data.resolved_at)}</dd></div><div><dt className="text-slate-500">Evidence window</dt><dd className="mt-1 text-slate-300">{formatUtc(query.data.window_start)}<br />to {formatUtc(query.data.window_end)}</dd></div></dl>
              </section>
              {user && user.role !== "VIEWER" && <section className="rounded-lg border border-slate-800 bg-[#0b111d] p-5">
                <h2 className="text-sm font-semibold">Edit incident</h2>
                <form onSubmit={(event) => {
                  event.preventDefault();
                  const data = new FormData(event.currentTarget);
                  update.mutate({
                    version: query.data?.version,
                    title: String(data.get("title")),
                    severity: String(data.get("severity")),
                  });
                }} className="mt-3">
                  <label className="block text-xs text-slate-500">Title<input name="title" defaultValue={query.data.title} required maxLength={300} className="mt-2 h-9 w-full rounded-md border border-slate-700 bg-[#080d17] px-3 text-sm text-slate-200" /></label>
                  <label className="mt-3 block text-xs text-slate-500">Severity<select name="severity" defaultValue={query.data.severity} className="mt-2 h-9 w-full rounded-md border border-slate-700 bg-[#080d17] px-3 text-sm text-slate-200"><option>P1</option><option>P2</option><option>P3</option><option>P4</option></select></label>
                  <button type="submit" disabled={update.isPending} className="mt-3 h-9 w-full rounded-md border border-slate-700 text-xs font-medium hover:border-slate-600 disabled:opacity-60">{update.isPending ? "Saving..." : "Save title and severity"}</button>
                </form>
              </section>}
              {user && user.role !== "VIEWER" && <section className="rounded-lg border border-slate-800 bg-[#0b111d] p-5"><h2 className="text-sm font-semibold">Annotation</h2><textarea value={annotation} onChange={(event) => setAnnotation(event.target.value)} maxLength={2000} rows={4} placeholder="Add a factual annotation..." className="mt-3 w-full rounded-md border border-slate-700 bg-[#080d17] px-3 py-2 text-sm" /><button type="button" disabled={!annotation.trim() || annotate.isPending} onClick={() => annotate.mutate()} className="mt-3 h-9 w-full rounded-md bg-blue-600 text-xs font-medium disabled:opacity-60">{annotate.isPending ? "Adding..." : "Add annotation"}</button></section>}
            </aside>
          </div>
          {lifecycleDialog && (
            <div className="fixed inset-0 z-[60] grid place-items-center bg-black/75 p-4" role="dialog" aria-modal="true" aria-labelledby="lifecycle-dialog-title" onKeyDown={(event) => { if (event.key === "Escape") { setLifecycleDialog(null); setLifecycleReason(""); setLifecycleDialogError(""); } }}>
              <div className="w-full max-w-md rounded-lg border border-slate-700 bg-[#0b111d] p-5 sm:p-6">
                <h2 id="lifecycle-dialog-title" className="text-lg font-semibold">
                  {lifecycleDialog === "RESOLVED" ? "Resolve incident" : "Reopen incident"}
                </h2>
                <p className="mt-1 text-sm text-slate-500">
                  {lifecycleDialog === "RESOLVED" ? "Provide the resolution reason." : "Provide the reopening reason."}
                </p>
                {lifecycleDialogError && <div className="mt-3 rounded border border-red-500/20 bg-red-500/5 px-3 py-2 text-sm text-red-300" role="alert">{lifecycleDialogError}</div>}
                <label className="mt-4 block text-sm text-slate-300" htmlFor="lifecycle-reason">
                  {lifecycleDialog === "RESOLVED" ? "Resolution reason" : "Reopening reason"}
                </label>
                <textarea
                  id="lifecycle-reason"
                  value={lifecycleReason}
                  onChange={(event) => setLifecycleReason(event.target.value)}
                  maxLength={1000}
                  rows={5}
                  required
                  className="mt-2 w-full resize-y rounded-md border border-slate-700 bg-[#080d17] px-3 py-2 text-sm"
                />
                <div className="mt-2 text-right text-xs text-slate-500">{lifecycleReason.length}/1000</div>
                <div className="mt-4 flex justify-end gap-2">
                  <button ref={lifecycleCloseRef} type="button" onClick={() => { setLifecycleDialog(null); setLifecycleReason(""); setLifecycleDialogError(""); }} className="h-10 rounded-md border border-slate-700 px-4 text-sm">Cancel</button>
                  <button
                    type="button"
                    disabled={update.isPending}
                    onClick={() => {
                      const reason = lifecycleReason.trim();
                      const validationError = validateLifecycleReason(reason);
                      if (validationError) {
                        setLifecycleDialogError(validationError === "A reason is required."
                          ? (lifecycleDialog === "RESOLVED" ? "Resolution reason is required." : "Reopening reason is required.")
                          : validationError);
                        return;
                      }
                      if (lifecycleDialog === "RESOLVED") {
                        update.mutate({ version: query.data.version, status: "RESOLVED", resolution_reason: reason });
                      } else {
                        update.mutate({ version: query.data.version, status: "OPEN", reopen_reason: reason });
                      }
                    }}
                    className="h-10 rounded-md bg-blue-600 px-4 text-sm font-medium disabled:opacity-60"
                  >
                    {update.isPending ? "Submitting..." : "Confirm"}
                  </button>
                </div>
              </div>
            </div>
          )}
        </>
      )}
    </AppShell>
  );
}

export default function IncidentDetailPage() {
  return (
    <Suspense fallback={<AppShell><LoadingState label="Loading incident..." /></AppShell>}>
      <IncidentDetailContent />
    </Suspense>
  );
}
