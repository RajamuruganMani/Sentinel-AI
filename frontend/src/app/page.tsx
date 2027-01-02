"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { AppShell } from "@/components/app-shell";
import { EmptyState, ErrorState, LoadingState } from "@/components/data-state";
import { SeverityBadge, StatusBadge } from "@/components/status";
import { localApi } from "@/lib/api";
import { formatDistanceToNow } from "@/lib/time";

export default function OverviewPage() {
  const services = useQuery({ queryKey: ["services"], queryFn: localApi.services });
  const incidents = useQuery({ queryKey: ["incidents", "overview"], queryFn: () => localApi.incidents({ limit: "25" }) });
  const logs = useQuery({ queryKey: ["logs", "overview"], queryFn: () => localApi.logs({ limit: "25" }) });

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
            <Link href="/incidents" className="text-xs text-blue-400">View all</Link>
          </div>
          {incidents.isLoading ? <LoadingState /> : incidents.isError ? <ErrorState message="Incidents unavailable." /> : !incidents.data?.items.length ? <div className="p-5"><EmptyState label="No incidents found." /></div> :
            <div className="max-h-[280px] overflow-y-auto divide-y divide-slate-800/80 overscroll-contain">
              {incidents.data.items.slice(0, 8).map((incident) => (
                <Link key={incident.id} href={`/incident?id=${incident.id}`} className="grid min-w-0 gap-2 px-5 py-3 hover:bg-slate-800/30 md:grid-cols-[minmax(0,1fr)_100px_120px]">
                  <div className="min-w-0"><div className="truncate text-sm">{incident.title}</div><div className="mt-1 truncate text-xs text-slate-500">{incident.service_slug} · {formatDistanceToNow(incident.opened_at)}</div></div>
                  <SeverityBadge severity={incident.severity} />
                  <StatusBadge status={incident.status} />
                </Link>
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
                      <Link href="/logs" className="mt-2 inline-block text-[11px] text-blue-400 hover:text-blue-300">Open full logs</Link>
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
                <Link key={service.id} href="/services" className="min-w-0 rounded-md border border-slate-800 px-4 py-2.5 hover:border-slate-700">
                  <div className="flex min-w-0 items-center justify-between gap-3"><span className="truncate text-sm">{service.name}</span><span className="shrink-0 text-[11px] text-slate-500">{service.health}</span></div>
                  <div className="mt-1 truncate text-xs text-slate-500">{service.slug} · {service.environment} · {service.enabled ? "Enabled" : "Disabled"}</div>
              </Link>
            ))}
          </div>}
      </section>
    </AppShell>
  );
}
