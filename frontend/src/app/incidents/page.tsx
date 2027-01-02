"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Plus } from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { EmptyState, ErrorState, LoadingState } from "@/components/data-state";
import { SeverityBadge, StatusBadge } from "@/components/status";
import { ApiError, createIdempotencyKey } from "@/lib/api";
import { dataApi as localApi } from "@/lib/data";
import { useAuth } from "@/lib/auth";
import { formatUtc } from "@/lib/time";
import { DataTableRegion } from "@/components/data-table";
import { DemoLink } from "@/components/demo-link";

export default function IncidentsPage() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [severity, setSeverity] = useState("");
  const [status, setStatus] = useState("");
  const [serviceId, setServiceId] = useState("");
  const [environment, setEnvironment] = useState("");
  const [origin, setOrigin] = useState("");
  const [fromTime, setFromTime] = useState("");
  const [toTime, setToTime] = useState("");
  const [cursor, setCursor] = useState("");
  const [showCreate, setShowCreate] = useState(false);
  const [createError, setCreateError] = useState("");

  const services = useQuery({ queryKey: ["services"], queryFn: localApi.services });
  const incidents = useQuery({
    queryKey: ["incidents", { search, severity, status, serviceId, environment, origin, fromTime, toTime, cursor }],
    queryFn: () => localApi.incidents({
      limit: "25",
      ...(search ? { search } : {}),
      ...(severity ? { severity } : {}),
      ...(status ? { status } : {}),
      ...(serviceId ? { service: serviceId } : {}),
      ...(environment ? { environment } : {}),
      ...(origin ? { origin } : {}),
      ...(fromTime ? { from: new Date(fromTime).toISOString() } : {}),
      ...(toTime ? { to: new Date(toTime).toISOString() } : {}),
      ...(cursor ? { cursor } : {}),
    }),
  });

  const create = useMutation({
    mutationFn: async (form: HTMLFormElement) => {
      const data = new FormData(form);
      const start = new Date(String(data.get("start")));
      const end = new Date(String(data.get("end")));
      if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) throw new Error("Enter valid UTC evidence window timestamps.");
      const payload = {
        service_id: String(data.get("service")),
        environment: services.data?.find((service) => service.id === String(data.get("service")))?.environment ?? "sandbox",
        title: String(data.get("title")),
        description: String(data.get("description")) || null,
        severity: String(data.get("severity")),
        window_start: start.toISOString(),
        window_end: end.toISOString(),
      };
      return localApi.createIncident(payload, createIdempotencyKey("incident"));
    },
    onSuccess: () => {
      setShowCreate(false);
      setCreateError("");
      void queryClient.invalidateQueries({ queryKey: ["incidents"] });
    },
    onError: (error) => setCreateError(error instanceof ApiError ? error.message : error instanceof Error ? error.message : "Incident creation failed."),
  });

  return (
    <AppShell>
      <div className="lg:flex lg:h-full lg:min-h-0 lg:flex-col">
      <div className="mb-5 flex shrink-0 items-end justify-between gap-4">
        <div><h1 className="text-2xl font-semibold">Incidents</h1><p className="mt-1 text-sm text-slate-500">Search and manage local incidents</p></div>
        {user && user.role !== "VIEWER" && <button type="button" onClick={() => setShowCreate(true)} className="flex h-10 items-center rounded-md bg-blue-600 px-4 text-sm font-medium hover:bg-blue-500"><Plus size={16} className="mr-2" />Create incident</button>}
      </div>
      <div className="mb-4 grid shrink-0 gap-2 md:grid-cols-4">
        <input value={search} onChange={(event) => { setCursor(""); setSearch(event.target.value); }} placeholder="Search incidents" className="h-10 rounded-md border border-slate-700 bg-[#0b111d] px-3 text-sm outline-none focus:border-blue-500" />
        <select value={severity} onChange={(event) => { setCursor(""); setSeverity(event.target.value); }} className="h-10 rounded-md border border-slate-700 bg-[#0b111d] px-3 text-sm"><option value="">All severities</option><option>P1</option><option>P2</option><option>P3</option><option>P4</option></select>
        <select value={status} onChange={(event) => { setCursor(""); setStatus(event.target.value); }} className="h-10 rounded-md border border-slate-700 bg-[#0b111d] px-3 text-sm"><option value="">All statuses</option><option>OPEN</option><option>INVESTIGATING</option><option>REVIEW_REQUIRED</option><option>MITIGATING</option><option>RESOLVED</option></select>
        <select aria-label="All services" value={serviceId} onChange={(event) => { setCursor(""); setServiceId(event.target.value); }} className="h-10 rounded-md border border-slate-700 bg-[#0b111d] px-3 text-sm"><option value="">All services</option>{services.data?.map((service) => <option key={service.id} value={service.id}>{service.name}</option>)}</select>
        <select value={environment} onChange={(event) => { setCursor(""); setEnvironment(event.target.value); }} className="h-10 rounded-md border border-slate-700 bg-[#0b111d] px-3 text-sm"><option value="">All environments</option><option>sandbox</option><option>fixture</option></select>
        <select value={origin} onChange={(event) => { setCursor(""); setOrigin(event.target.value); }} className="h-10 rounded-md border border-slate-700 bg-[#0b111d] px-3 text-sm"><option value="">All origins</option><option>manual</option><option>auto</option><option>import</option></select>
        <label className="text-xs text-slate-500">From<input value={fromTime} onChange={(event) => { setCursor(""); setFromTime(event.target.value); }} type="datetime-local" className="mt-1 h-10 w-full rounded-md border border-slate-700 bg-[#0b111d] px-3 text-sm text-slate-300" /></label>
        <label className="text-xs text-slate-500">To<input value={toTime} onChange={(event) => { setCursor(""); setToTime(event.target.value); }} type="datetime-local" className="mt-1 h-10 w-full rounded-md border border-slate-700 bg-[#0b111d] px-3 text-sm text-slate-300" /></label>
      </div>
      <DataTableRegion label="Incidents table" className="lg:flex-1 lg:min-h-0">
        {incidents.isLoading ? <LoadingState /> : incidents.isError ? <ErrorState message={incidents.error instanceof Error ? incidents.error.message : "Incidents unavailable."} /> : !incidents.data?.items.length ? <div className="p-5"><EmptyState label="No incidents match these filters." /></div> :
          <table className="w-full min-w-[760px] text-left">
            <thead className="sticky top-0 z-10 border-b border-slate-800 bg-[#0b111d] text-xs uppercase tracking-wider text-slate-500"><tr><th className="px-5 py-3">Title</th><th className="px-4 py-3">Service</th><th className="px-4 py-3">Severity</th><th className="px-4 py-3">Status</th><th className="px-4 py-3">Origin</th><th className="px-5 py-3">Opened</th></tr></thead>
            <tbody className="divide-y divide-slate-800/80">{incidents.data.items.map((incident) => (
              <tr key={incident.id} className="hover:bg-slate-800/30"><td className="px-5 py-3"><DemoLink href={`/incident?id=${incident.id}`} className="block max-w-[280px] truncate text-sm font-medium text-blue-300">{incident.title}</DemoLink></td><td className="px-4 py-3 text-xs text-slate-400">{incident.service_slug}<div className="mt-1 text-slate-600">{incident.environment}</div></td><td className="px-4 py-3"><SeverityBadge severity={incident.severity} /></td><td className="px-4 py-3"><StatusBadge status={incident.status} /></td><td className="px-4 py-3 text-xs text-slate-400">{incident.origin}</td><td className="px-5 py-3 text-xs text-slate-400">{formatUtc(incident.opened_at)}</td></tr>
            ))}</tbody>
          </table>}
        {incidents.data?.next_cursor && <button type="button" onClick={() => setCursor(incidents.data?.next_cursor ?? "")} className="m-4 h-9 rounded-md border border-slate-700 px-3 text-xs text-slate-300">Next page</button>}
      </DataTableRegion>
      </div>

      {showCreate && <div className="fixed inset-0 z-40 grid place-items-center bg-black/70 p-4" role="dialog" aria-modal="true" aria-labelledby="create-title">
        <form onSubmit={(event) => { event.preventDefault(); create.mutate(event.currentTarget); }} className="w-full max-w-lg rounded-lg border border-slate-700 bg-[#0b111d] p-6">
          <h2 id="create-title" className="text-lg font-semibold">Create incident</h2>
          {createError && <div className="mt-3 rounded border border-red-500/20 bg-red-500/5 px-3 py-2 text-sm text-red-300" role="alert">{createError}</div>}
          <label className="mt-5 block text-sm">Service<select name="service" required className="mt-2 h-10 w-full rounded-md border border-slate-700 bg-[#080d17] px-3">{services.data?.filter((service) => service.enabled).map((service) => <option key={service.id} value={service.id}>{service.name} ({service.environment})</option>)}</select></label>
          <label className="mt-3 block text-sm">Title<input name="title" required maxLength={300} className="mt-2 h-10 w-full rounded-md border border-slate-700 bg-[#080d17] px-3" /></label>
          <label className="mt-3 block text-sm">Description<textarea name="description" maxLength={5000} rows={3} className="mt-2 w-full rounded-md border border-slate-700 bg-[#080d17] px-3 py-2" /></label>
          <label className="mt-3 block text-sm">Severity<select name="severity" required className="mt-2 h-10 w-full rounded-md border border-slate-700 bg-[#080d17] px-3"><option>P1</option><option>P2</option><option>P3</option><option>P4</option></select></label>
          <div className="mt-3 grid gap-3 sm:grid-cols-2"><label className="text-sm">Window start<input name="start" type="datetime-local" required className="mt-2 h-10 w-full rounded-md border border-slate-700 bg-[#080d17] px-3" /></label><label className="text-sm">Window end<input name="end" type="datetime-local" required className="mt-2 h-10 w-full rounded-md border border-slate-700 bg-[#080d17] px-3" /></label></div>
          <div className="mt-6 flex justify-end gap-2"><button type="button" onClick={() => setShowCreate(false)} className="h-10 rounded-md border border-slate-700 px-4 text-sm">Cancel</button><button type="submit" disabled={create.isPending} className="h-10 rounded-md bg-blue-600 px-4 text-sm font-medium disabled:opacity-60">{create.isPending ? "Creating..." : "Create"}</button></div>
        </form>
      </div>}
    </AppShell>
  );
}
