"use client";

import { useQuery } from "@tanstack/react-query";
import { AppShell } from "@/components/app-shell";
import { EmptyState, ErrorState, LoadingState } from "@/components/data-state";
import { SeverityBadge, StatusBadge } from "@/components/status";
import { dataApi } from "@/lib/data";
import { isDemoMode } from "@/lib/mode";
import { formatDistanceToNow } from "@/lib/time";
import { Activity, Github, ShieldCheck } from "lucide-react";
import { DemoLink } from "@/components/demo-link";

export function OverviewContent() {
  const services = useQuery({ queryKey: ["services"], queryFn: dataApi.services });
  const incidents = useQuery({ queryKey: ["incidents", "overview"], queryFn: () => dataApi.incidents({ limit: "25" }) });
  const logs = useQuery({ queryKey: ["logs", "overview"], queryFn: () => dataApi.logs({ limit: "25" }) });

  return (
    <AppShell>
      <div className="mb-6">
        <h1 className="text-2xl font-semibold">Overview</h1>
        <p className="mt-1 text-sm text-slate-500">Current local incident and import state</p>
      </div>
      <div className="grid min-w-0 items-stretch gap-4 sm:grid-cols-3">
        {[
          { label: "Registered services", value: services.data?.length, detail: "Enabled and disabled services" },
          { label: "Displayed incidents", value: incidents.data?.items.length, detail: "This retrieved page only" },
          { label: "Open incidents", value: incidents.data?.items.filter((item) => item.status !== "RESOLVED").length, detail: "Among the retrieved page" },
        ].map((card) => (
          <div key={card.label} className="min-w-0 rounded-lg border border-slate-800 bg-[#0b111d] p-4">
            <div className="text-xs uppercase tracking-wider text-slate-500">{card.label}</div>
            <div className="mt-2 text-3xl font-semibold">{card.value ?? "—"}</div>
            <div className="mt-2 text-xs text-slate-500">{card.detail}</div>
          </div>
        ))}
      </div>
      <div className="mt-5 grid min-w-0 gap-5 xl:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
        <section className="min-w-0 overflow-hidden rounded-lg border border-slate-800 bg-[#0b111d]">
          <div className="flex items-center justify-between border-b border-slate-800 px-5 py-4">
            <h2 className="text-sm font-semibold">Recent incidents</h2>
            <DemoLink href="/incidents" className="text-xs text-blue-400">View all</DemoLink>
          </div>
          {incidents.isLoading ? <LoadingState /> : incidents.isError ? <ErrorState message="Incidents unavailable." /> : !incidents.data?.items.length ? <div className="p-5"><EmptyState label="No incidents found." /></div> :
            <div className="max-h-[280px] overflow-y-auto divide-y divide-slate-800/80 overscroll-contain">
              {incidents.data.items.slice(0, 8).map((incident) => (
                <DemoLink key={incident.id} href={`/incident?id=${incident.id}`} className="grid min-w-0 gap-2 px-5 py-3 hover:bg-slate-800/30 md:grid-cols-[minmax(0,1fr)_100px_120px]">
                  <div className="min-w-0"><div className="truncate text-sm">{incident.title}</div><div className="mt-1 truncate text-xs text-slate-500">{incident.service_slug} · {formatDistanceToNow(incident.opened_at)}</div></div>
                  <SeverityBadge severity={incident.severity} />
                  <StatusBadge status={incident.status} />
                </DemoLink>
              ))}
            </div>}
        </section>
          <section className="min-w-0 overflow-hidden rounded-lg border border-slate-800 bg-[#0b111d]">
          <div className="border-b border-slate-800 px-5 py-4"><h2 className="text-sm font-semibold">Recent imported logs</h2></div>
          {logs.isLoading ? <LoadingState /> : logs.isError ? <ErrorState message="Log data unavailable." /> : !logs.data?.items.length ? <div className="p-5"><EmptyState label="No log events found." /></div> :
              <div className="max-h-[280px] overflow-y-auto divide-y divide-slate-800/80 overscroll-contain">
              {logs.data.items.slice(0, 8).map((log) => (
                  <div key={log.id} className="min-w-0 px-5 py-3">
                    <div className="flex min-w-0 items-center justify-between gap-3"><span className="shrink-0 text-xs font-semibold text-slate-300">{log.level}</span><span className="min-w-0 truncate text-[11px] text-slate-500">{new Date(log.timestamp).toLocaleString()}</span></div>
                    <details className="mt-1 min-w-0">
                      <summary className="cursor-pointer truncate text-xs text-slate-400" title={log.message_redacted}>{log.message_redacted}</summary>
                      <p className="mt-2 break-words whitespace-pre-wrap text-xs leading-relaxed text-slate-300">{log.message_redacted}</p>
                      {log.trace_id && <p className="mt-2 break-all text-[11px] text-slate-500">Trace: {log.trace_id}</p>}
                      <DemoLink href="/logs" className="mt-2 inline-block text-[11px] text-blue-400 hover:text-blue-300">Open full logs</DemoLink>
                    </details>
                </div>
              ))}
            </div>}
        </section>
      </div>
        <section className="mt-5 min-w-0 rounded-lg border border-slate-800 bg-[#0b111d] p-4">
        <h2 className="text-sm font-semibold">Service status</h2>
        {services.isLoading ? <LoadingState /> : services.isError ? <ErrorState message="Services unavailable." /> : !services.data?.length ? <div className="mt-4"><EmptyState label="No registered services." /></div> :
            <div className="mt-3 grid min-w-0 gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {services.data.map((service) => (
                <DemoLink key={service.id} href="/services" className="min-w-0 rounded-md border border-slate-800 px-4 py-2.5 hover:border-slate-700">
                  <div className="flex min-w-0 items-center justify-between gap-3"><span className="truncate text-sm">{service.name}</span><span className="shrink-0 text-[11px] text-slate-500">{service.health}</span></div>
                  <div className="mt-1 truncate text-xs text-slate-500">{service.slug} · {service.environment} · {service.enabled ? "Enabled" : "Disabled"}</div>
              </DemoLink>
            ))}
          </div>}
      </section>
    </AppShell>
  );
}

function PublicDemoEntry() {
  return (
    <main className="min-h-dvh bg-[#080d17] px-5 text-slate-100">
      <div className="mx-auto flex min-h-dvh max-w-6xl flex-col justify-center py-12">
        <header className="mb-10 flex items-center gap-3">
          <div className="grid h-10 w-10 place-items-center rounded-md border border-blue-500/30 bg-blue-500/10 text-blue-400">
            <Activity size={21} />
          </div>
          <div>
            <div className="text-lg font-semibold">Sentinel AI</div>
            <div className="text-xs uppercase tracking-[0.18em] text-slate-500">Interactive portfolio demo</div>
          </div>
        </header>
        <section className="grid gap-8 lg:grid-cols-[minmax(0,1.15fr)_minmax(320px,.85fr)]">
          <div>
            <div className="mb-5 inline-flex items-center gap-2 rounded-full border border-emerald-500/20 bg-emerald-500/5 px-3 py-1.5 text-xs font-medium text-emerald-300">
              <ShieldCheck size={14} />
              Interactive demo — synthetic data; no live AI or external actions
            </div>
            <h1 className="max-w-3xl text-4xl font-semibold leading-tight md:text-6xl">
              Evidence-first incident investigation
            </h1>
            <p className="mt-5 max-w-2xl text-base leading-7 text-slate-400 md:text-lg">
              Explore Sentinel AI&apos;s local-first console with realistic synthetic incidents,
              log records and lifecycle workflows. No account or backend is required.
            </p>
            <div className="mt-8 flex flex-col gap-3 sm:flex-row">
              <a href="/Sentinel-AI/overview/" className="grid h-12 place-items-center rounded-md bg-blue-600 px-6 text-sm font-semibold text-white hover:bg-blue-500">
                Launch demo
              </a>
              <a href="https://github.com/RajamuruganMani/Sentinel-AI" target="_blank" rel="noreferrer" className="flex h-12 items-center justify-center rounded-md border border-slate-700 px-5 text-sm font-medium text-slate-200 hover:border-slate-600">
                <Github size={16} className="mr-2" />
                View repository
              </a>
            </div>
          </div>
          <div className="rounded-lg border border-slate-800 bg-[#0b111d] p-6">
            <h2 className="text-sm font-semibold">What is simulated?</h2>
            <ul className="mt-4 space-y-3 text-sm text-slate-400">
              <li>5 synthetic services and 10 incidents</li>
              <li>70 synthetic log records</li>
              <li>Admin, Developer and Viewer permissions</li>
              <li>Incident transitions, annotations and imports</li>
            </ul>
            <div className="mt-6 border-t border-slate-800 pt-5 text-xs leading-5 text-slate-500">
              Autonomous AI investigation and RAG are not included in this replay.
              Changes remain in this browser and can be reset at any time.
            </div>
          </div>
        </section>
      </div>
    </main>
  );
}

export default function Page() {
  return isDemoMode ? <PublicDemoEntry /> : <OverviewContent />;
}
