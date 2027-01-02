"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Plus } from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { EmptyState, ErrorState, LoadingState } from "@/components/data-state";
import { ApiError } from "@/lib/api";
import { dataApi as localApi } from "@/lib/data";
import { useAuth } from "@/lib/auth";
import { formatUtc } from "@/lib/time";
import { DataTableRegion } from "@/components/data-table";

export default function ServicesPage() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [showCreate, setShowCreate] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const services = useQuery({ queryKey: ["services"], queryFn: localApi.services });
  const save = useMutation({
    mutationFn: (form: HTMLFormElement) => {
      const data = new FormData(form);
      return localApi.createService({ slug: String(data.get("slug")), name: String(data.get("name")), environment: String(data.get("environment")), enabled: data.get("enabled") === "on" });
    },
    onSuccess: async () => { setShowCreate(false); setError(""); await queryClient.invalidateQueries({ queryKey: ["services"] }); },
    onError: (caught) => setError(caught instanceof ApiError ? caught.message : "Service could not be created."),
  });
  const edit = useMutation({
    mutationFn: (form: HTMLFormElement) => {
      const data = new FormData(form);
      const id = String(data.get("id"));
      return localApi.updateService(id, {
        slug: String(data.get("slug")),
        name: String(data.get("name")),
        environment: String(data.get("environment")),
        enabled: data.get("enabled") === "on",
      });
    },
    onSuccess: async () => {
      setEditingId(null);
      setError("");
      await queryClient.invalidateQueries({ queryKey: ["services"] });
    },
    onError: (caught) => setError(caught instanceof ApiError ? caught.message : "Service could not be updated."),
  });
  const editingService = services.data?.find((service) => service.id === editingId);

  return (
    <AppShell>
      <div className="lg:flex lg:h-full lg:min-h-0 lg:flex-col">
      <div className="mb-5 flex shrink-0 items-end justify-between"><div><h1 className="text-2xl font-semibold">Services</h1><p className="mt-1 text-sm text-slate-500">Registered local service targets</p></div>{user?.role === "ADMIN" && <button type="button" onClick={() => setShowCreate(true)} className="flex h-10 items-center rounded-md bg-blue-600 px-4 text-sm font-medium"><Plus size={16} className="mr-2" />Add service</button>}</div>
      <DataTableRegion label="Services table" className="lg:flex-1 lg:min-h-0">
        {services.isLoading ? <LoadingState /> : services.isError ? <ErrorState message="Services unavailable." /> : !services.data?.length ? <div className="p-5"><EmptyState label="No registered services." /></div> :
          <table className="w-full min-w-[720px] text-left"><thead className="sticky top-0 z-10 border-b border-slate-800 bg-[#0b111d] text-xs uppercase tracking-wider text-slate-500"><tr><th className="px-5 py-3">Name</th><th className="px-4 py-3">Slug</th><th className="px-4 py-3">Environment</th><th className="px-4 py-3">Status</th><th className="px-4 py-3">Health</th><th className="px-5 py-3">Created</th>{user?.role === "ADMIN" && <th className="px-5 py-3">Action</th>}</tr></thead><tbody className="divide-y divide-slate-800/80">{services.data.map((service) => <tr key={service.id}><td className="px-5 py-3 text-sm">{service.name}</td><td className="px-4 py-3 text-xs text-slate-400">{service.slug}</td><td className="px-4 py-3 text-xs text-slate-400">{service.environment}</td><td className="px-4 py-3 text-xs">{service.enabled ? "Enabled" : "Disabled"}</td><td className="px-4 py-3 text-xs text-slate-400">{service.health}</td><td className="px-5 py-3 text-xs text-slate-400">{formatUtc(service.created_at)}</td>{user?.role === "ADMIN" && <td className="px-5 py-3"><button type="button" onClick={() => { setError(""); setEditingId(service.id); }} className="h-8 rounded-md border border-slate-700 px-3 text-xs hover:border-slate-600">Edit</button></td>}</tr>)}</tbody></table>}
      </DataTableRegion>
      </div>
      {showCreate && <div className="fixed inset-0 z-40 grid place-items-center bg-black/70 p-4" role="dialog" aria-modal="true"><form onSubmit={(event) => { event.preventDefault(); save.mutate(event.currentTarget); }} className="w-full max-w-md rounded-lg border border-slate-700 bg-[#0b111d] p-6"><h2 className="text-lg font-semibold">Create service</h2>{error && <div className="mt-3 rounded border border-red-500/20 bg-red-500/5 px-3 py-2 text-sm text-red-300" role="alert">{error}</div>}<label className="mt-5 block text-sm">Name<input name="name" required minLength={1} maxLength={200} className="mt-2 h-10 w-full rounded-md border border-slate-700 bg-[#080d17] px-3" /></label><label className="mt-3 block text-sm">Slug<input name="slug" required minLength={2} maxLength={100} className="mt-2 h-10 w-full rounded-md border border-slate-700 bg-[#080d17] px-3" /></label><label className="mt-3 block text-sm">Environment<select name="environment" className="mt-2 h-10 w-full rounded-md border border-slate-700 bg-[#080d17] px-3"><option>sandbox</option><option>fixture</option></select></label><label className="mt-3 flex items-center gap-2 text-sm"><input name="enabled" type="checkbox" defaultChecked />Enabled</label><div className="mt-6 flex justify-end gap-2"><button type="button" onClick={() => setShowCreate(false)} className="h-10 rounded-md border border-slate-700 px-4 text-sm">Cancel</button><button type="submit" disabled={save.isPending} className="h-10 rounded-md bg-blue-600 px-4 text-sm font-medium">{save.isPending ? "Creating..." : "Create"}</button></div></form></div>}
      {editingService && <div className="fixed inset-0 z-40 grid place-items-center bg-black/70 p-4" role="dialog" aria-modal="true" aria-labelledby="edit-service-title"><form onSubmit={(event) => { event.preventDefault(); edit.mutate(event.currentTarget); }} className="w-full max-w-md rounded-lg border border-slate-700 bg-[#0b111d] p-6"><h2 id="edit-service-title" className="text-lg font-semibold">Edit service</h2>{error && <div className="mt-3 rounded border border-red-500/20 bg-red-500/5 px-3 py-2 text-sm text-red-300" role="alert">{error}</div>}<input name="id" type="hidden" value={editingService.id} /><label className="mt-5 block text-sm">Name<input name="name" required minLength={1} maxLength={200} defaultValue={editingService.name} className="mt-2 h-10 w-full rounded-md border border-slate-700 bg-[#080d17] px-3" /></label><label className="mt-3 block text-sm">Slug<input name="slug" required minLength={2} maxLength={100} defaultValue={editingService.slug} className="mt-2 h-10 w-full rounded-md border border-slate-700 bg-[#080d17] px-3" /></label><label className="mt-3 block text-sm">Environment<select name="environment" defaultValue={editingService.environment} className="mt-2 h-10 w-full rounded-md border border-slate-700 bg-[#080d17] px-3"><option>sandbox</option><option>fixture</option></select></label><label className="mt-3 flex items-center gap-2 text-sm"><input name="enabled" type="checkbox" defaultChecked={editingService.enabled} />Enabled</label><div className="mt-6 flex justify-end gap-2"><button type="button" onClick={() => setEditingId(null)} className="h-10 rounded-md border border-slate-700 px-4 text-sm">Cancel</button><button type="submit" disabled={edit.isPending} className="h-10 rounded-md bg-blue-600 px-4 text-sm font-medium">{edit.isPending ? "Saving..." : "Save changes"}</button></div></form></div>}
    </AppShell>
  );
}
