"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { FileUp, Upload, X } from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { EmptyState, ErrorState, LoadingState } from "@/components/data-state";
import { ApiError, createIdempotencyKey } from "@/lib/api";
import { dataApi as localApi } from "@/lib/data";
import { useAuth } from "@/lib/auth";
import { formatUtc } from "@/lib/time";
import { DataTableRegion } from "@/components/data-table";
import { isDemoMode } from "@/lib/mode";

type ImportResult = {
  batch_id: string;
  status: string;
  accepted: number;
  rejected: number;
  duplicates: number;
  sanitized_errors?: Array<Record<string, unknown>>;
};

export function getImportOutcome(result: ImportResult): { label: string; tone: string } {
  if (result.status === "FAILED") return { label: "Ingestion failed", tone: "text-red-300" };
  if (result.status === "PROCESSING" || result.status === "RECEIVED") return { label: "Processing incomplete", tone: "text-amber-300" };
  if (result.accepted === 0 && result.rejected > 0) return { label: "Processing completed: all rows were rejected", tone: "text-red-300" };
  if (result.accepted === 0 && result.duplicates > 0) return { label: "Duplicate-only import", tone: "text-amber-200" };
  if (result.rejected > 0) return { label: "Partial import", tone: "text-amber-200" };
  return { label: "Successful import", tone: "text-emerald-300" };
}

export default function LogsPage() {
  const { user, demoResetVersion } = useAuth();
  const queryClient = useQueryClient();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const dialogCloseRef = useRef<HTMLButtonElement>(null);
  const [observedDemoResetVersion, setObservedDemoResetVersion] = useState(demoResetVersion);
  const [serviceId, setServiceId] = useState("");
  const [level, setLevel] = useState("");
  const [search, setSearch] = useState("");
  const [source, setSource] = useState("");
  const [cursor, setCursor] = useState("");
  const [fromTime, setFromTime] = useState("");
  const [toTime, setToTime] = useState("");
  const [showImport, setShowImport] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const [importError, setImportError] = useState("");
  const [result, setResult] = useState<ImportResult | null>(null);
  const [importServiceId, setImportServiceId] = useState(isDemoMode ? "svc-order" : "");
  const [importSource, setImportSource] = useState("upload");
  const [sourceTimezone, setSourceTimezone] = useState("UTC");
  const [demoFixture, setDemoFixture] = useState("");

  useEffect(() => {
    if (showImport) dialogCloseRef.current?.focus();
  }, [showImport]);

  if (isDemoMode && observedDemoResetVersion !== demoResetVersion) {
    setObservedDemoResetVersion(demoResetVersion);
    setServiceId("");
    setLevel("");
    setSearch("");
    setSource("");
    setCursor("");
    setFromTime("");
    setToTime("");
    setShowImport(false);
    setSelectedFile(null);
    setDemoFixture("");
    setImportError("");
    setResult(null);
    setImportServiceId("svc-order");
    setImportSource("upload");
    setSourceTimezone("UTC");
  }

  const services = useQuery({ queryKey: ["services"], queryFn: localApi.services });
  const logs = useQuery({
    queryKey: ["logs", { serviceId, level, search, source, fromTime, toTime, cursor }],
    queryFn: () => localApi.logs({
      limit: "50",
      ...(serviceId ? { service_id: serviceId } : {}),
      ...(level ? { level } : {}),
      ...(search ? { search } : {}),
      ...(source ? { source } : {}),
      ...(cursor ? { cursor } : {}),
      ...(fromTime ? { from: new Date(fromTime).toISOString() } : {}),
      ...(toTime ? { to: new Date(toTime).toISOString() } : {}),
    }),
  });

  const validFile = (file: File | null) =>
    file !== null && file.size <= 5_242_880 && /\.(jsonl|txt|log)$/i.test(file.name);

  const selectFile = (file: File | undefined) => {
    setResult(null);
    setImportError("");
    if (!file) return;
    if (file.size > 5_242_880) {
      setSelectedFile(null);
      setImportError("The file exceeds the 5 MiB upload limit.");
      return;
    }
    if (!/\.(jsonl|txt|log)$/i.test(file.name)) {
      setSelectedFile(null);
      setImportError("Only .jsonl, .txt, and .log files are supported.");
      return;
    }
    setSelectedFile(file);
  };

  const importLogs = useMutation({
    mutationFn: () => {
      if (!selectedFile) throw new Error("Select a log file.");
      if (!validFile(selectedFile)) throw new Error("Select a valid .jsonl, .txt, or .log file under 5 MiB.");
      if (!importServiceId) throw new Error("Select the registered target service.");
      const form = new FormData();
      form.set("file", selectedFile);
      form.set("service_id", importServiceId);
      form.set("source", importSource);
      form.set("source_timezone", sourceTimezone.trim() || "UTC");
      return localApi.importLogs(form, createIdempotencyKey("log-import"));
    },
    onSuccess: async (value) => {
      setResult(value);
      setImportError("");
      void queryClient.invalidateQueries({ queryKey: ["logs"] });
      try {
        const batch = await localApi.ingestion(value.batch_id);
        setResult({
          ...value,
          status: batch.status,
          accepted: batch.accepted,
          rejected: batch.rejected,
          duplicates: batch.duplicates,
          sanitized_errors: batch.sanitized_errors,
        });
      } catch (caught) {
        setImportError(caught instanceof ApiError ? caught.message : "The ingestion batch result could not be retrieved.");
      }
    },
    onError: (error) => {
      if (error instanceof ApiError && error.status === 422) {
        setImportError(`${error.message} If this is JSONL, verify that service_id or fixture environment matches the selected registered service.`);
      } else {
        setImportError(error instanceof ApiError ? error.message : error instanceof Error ? error.message : "Log import failed.");
      }
    },
  });

  const outcome = (): { label: string; tone: string } => {
    return result ? getImportOutcome(result) : { label: "No result", tone: "text-slate-400" };
  };

  return (
    <AppShell>
      <div className="lg:flex lg:h-full lg:min-h-0 lg:flex-col">
      <div className="mb-5 flex shrink-0 flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0"><h1 className="text-2xl font-semibold">Logs</h1><p className="mt-1 text-sm text-slate-500">Sanitized log events and bounded imports</p></div>
        {user && user.role !== "VIEWER" && <button type="button" onClick={() => { setShowImport(true); setResult(null); setSelectedFile(null); setDemoFixture(""); setImportError(""); }} className="flex h-11 items-center justify-center rounded-md bg-blue-600 px-4 text-sm font-medium sm:self-auto"><Upload size={16} className="mr-2" />Import logs</button>}
      </div>
      <div className="mb-4 grid shrink-0 min-w-0 gap-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
        <select aria-label="Service filter" value={serviceId} onChange={(event) => { setCursor(""); setServiceId(event.target.value); }} className="h-11 min-w-0 rounded-md border border-slate-700 bg-[#0b111d] px-3 text-sm"><option value="">All services</option>{services.data?.map((service) => <option key={service.id} value={service.id}>{service.name}</option>)}</select>
        <select aria-label="Log level filter" value={level} onChange={(event) => { setCursor(""); setLevel(event.target.value); }} className="h-11 min-w-0 rounded-md border border-slate-700 bg-[#0b111d] px-3 text-sm"><option value="">All levels</option>{["TRACE","DEBUG","INFO","WARN","ERROR","FATAL"].map((value) => <option key={value}>{value}</option>)}</select>
        <select aria-label="Source filter" value={source} onChange={(event) => { setCursor(""); setSource(event.target.value); }} className="h-11 min-w-0 rounded-md border border-slate-700 bg-[#0b111d] px-3 text-sm"><option value="">All sources</option><option value="collector">Collector</option><option value="fixture">Fixture</option><option value="simulator">Simulator</option><option value="upload">Upload</option></select>
        <input aria-label="Search logs" value={search} onChange={(event) => { setCursor(""); setSearch(event.target.value); }} placeholder="Search message or trace" className="h-11 min-w-0 rounded-md border border-slate-700 bg-[#0b111d] px-3 text-sm" />
        <label className="min-w-0 text-xs text-slate-500">From<input value={fromTime} onChange={(event) => { setCursor(""); setFromTime(event.target.value); }} type="datetime-local" className="mt-1 h-11 w-full min-w-0 rounded-md border border-slate-700 bg-[#0b111d] px-3 text-sm text-slate-300" /></label>
        <label className="min-w-0 text-xs text-slate-500">To<input value={toTime} onChange={(event) => { setCursor(""); setToTime(event.target.value); }} type="datetime-local" className="mt-1 h-11 w-full min-w-0 rounded-md border border-slate-700 bg-[#0b111d] px-3 text-sm text-slate-300" /></label>
      </div>
      <DataTableRegion label="Log table" className="lg:flex-1 lg:min-h-0">
        {logs.isLoading ? <LoadingState /> : logs.isError ? <ErrorState message={logs.error instanceof Error ? logs.error.message : "Logs unavailable."} /> : !logs.data?.items.length ? <div className="p-5"><EmptyState label="No log events match these filters." /></div> :
          <table className="w-full min-w-[900px] text-left"><thead className="sticky top-0 z-10 border-b border-slate-800 bg-[#0b111d] text-xs uppercase tracking-wider text-slate-500"><tr><th className="px-5 py-3">Timestamp</th><th className="px-3 py-3">Level</th><th className="px-3 py-3">Service</th><th className="px-3 py-3">Source / logger</th><th className="px-5 py-3">Message</th></tr></thead><tbody className="divide-y divide-slate-800/80">{logs.data.items.map((log) => <tr key={log.id} className="align-top"><td className="whitespace-nowrap px-5 py-3 text-xs text-slate-400">{formatUtc(log.timestamp)}</td><td className="px-3 py-3 text-xs font-semibold">{log.level}</td><td className="max-w-32 truncate px-3 py-3 text-xs text-slate-400">{services.data?.find((service) => service.id === log.service_id)?.slug ?? log.service_id}</td><td className="px-3 py-3 text-xs text-slate-400"><div>{log.source}</div><div className="mt-1 truncate text-slate-600">{log.logger}</div></td><td className="max-w-[420px] px-5 py-3"><details><summary className="cursor-pointer truncate text-xs text-slate-300">{log.message_redacted}</summary><pre className="mt-3 max-h-64 max-w-full overflow-auto whitespace-pre-wrap break-words text-xs text-slate-300">{JSON.stringify(log.attributes, null, 2)}</pre>{log.trace_id && <div className="mt-2 break-all text-[11px] text-slate-500">Trace: {log.trace_id}</div>}</details></td></tr>)}</tbody></table>}
        {logs.data?.next_cursor && <button type="button" onClick={() => setCursor(logs.data?.next_cursor ?? "")} className="m-4 h-11 rounded-md border border-slate-700 px-3 text-xs text-slate-300">Next page</button>}
      </DataTableRegion>
      </div>

      {showImport && (
        <div className="fixed inset-0 z-[70] grid place-items-center bg-black/75 p-2 sm:p-4" role="dialog" aria-modal="true" aria-labelledby="import-dialog-title" onKeyDown={(event) => { if (event.key === "Escape") setShowImport(false); }}>
          <form onSubmit={(event) => { event.preventDefault(); importLogs.mutate(); }} className="flex max-h-[calc(100dvh-1rem)] w-full max-w-lg flex-col overflow-hidden rounded-lg border border-slate-700 bg-[#0b111d] sm:max-h-[calc(100dvh-2rem)]">
            <div className="flex shrink-0 items-center justify-between border-b border-slate-800 px-5 py-4"><h2 id="import-dialog-title" className="text-lg font-semibold">Import logs</h2><button ref={dialogCloseRef} type="button" onClick={() => setShowImport(false)} className="grid h-10 w-10 place-items-center rounded-md text-slate-400 hover:bg-slate-800" aria-label="Close import dialog"><X size={18} /></button></div>
            <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
              {importError && <div className="mb-4 rounded border border-red-500/20 bg-red-500/5 px-3 py-2 text-sm text-red-300" role="alert">{importError}</div>}
              {isDemoMode ? (
                <label className="mb-4 block text-sm">
                  Bundled synthetic fixture
                  <select
                    value={demoFixture}
                    onChange={(event) => {
                      const name = event.target.value;
                      setDemoFixture(name);
                      setResult(null);
                      setImportError("");
                      setSelectedFile(name ? new File(["synthetic-fixture"], name, { type: "text/plain" }) : null);
                    }}
                    className="mt-2 h-11 w-full rounded-md border border-slate-700 bg-[#080d17] px-3"
                  >
                    <option value="">Select a sample fixture</option>
                    <option value="success-synthetic.jsonl">Successful import</option>
                    <option value="partial-synthetic.jsonl">Partial rejection</option>
                    <option value="duplicate-synthetic.jsonl">Duplicate-only import (Order Processing / Upload / UTC)</option>
                    <option value="rejected-synthetic.jsonl">Fully rejected import</option>
                  </select>
                </label>
              ) : (
                <input ref={fileInputRef} name="file" type="file" accept=".jsonl,.txt,.log" className="sr-only" onChange={(event) => selectFile(event.target.files?.[0])} />
              )}
              {!isDemoMode && (
              <div
                role="button"
                tabIndex={0}
                onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); fileInputRef.current?.click(); } }}
                onClick={() => fileInputRef.current?.click()}
                onDragEnter={(event) => { event.preventDefault(); setDragActive(true); }}
                onDragOver={(event) => event.preventDefault()}
                onDragLeave={(event) => { event.preventDefault(); setDragActive(false); }}
                onDrop={(event) => { event.preventDefault(); setDragActive(false); selectFile(event.dataTransfer.files?.[0]); }}
                className={`grid min-h-40 cursor-pointer place-items-center rounded-lg border-2 border-dashed px-4 py-6 text-center ${dragActive ? "border-blue-400 bg-blue-500/10" : "border-slate-700 bg-[#080d17] hover:border-slate-600"}`}
              >
                <div className="min-w-0">
                  <FileUp className="mx-auto text-blue-400" size={28} />
                  {selectedFile ? (
                    <>
                      <div className="mt-3 max-w-full truncate text-sm font-medium text-slate-200" title={selectedFile.name}>{selectedFile.name}</div>
                      <div className="mt-1 text-xs text-slate-500">{(selectedFile.size / 1024).toFixed(1)} KiB</div>
                    </>
                  ) : (
                    <div className="mt-3 text-sm text-slate-300">Drop a log file here</div>
                  )}
                  <span className="mt-3 inline-flex h-10 items-center rounded-md border border-slate-600 px-4 text-sm font-medium">Choose file</span>
                  <div className="mt-2 text-xs text-slate-500">.jsonl, .txt, or .log · maximum 5 MiB</div>
                </div>
              </div>
              )}
              {selectedFile && <button type="button" onClick={() => { setSelectedFile(null); setDemoFixture(""); setResult(null); if (fileInputRef.current) fileInputRef.current.value = ""; }} className="mt-3 h-10 rounded-md border border-slate-700 px-3 text-xs">{isDemoMode ? "Remove sample" : "Remove file"}</button>}

              <label className="mt-4 block text-sm">Target service<select value={importServiceId} onChange={(event) => setImportServiceId(event.target.value)} required className="mt-2 h-11 w-full rounded-md border border-slate-700 bg-[#080d17] px-3">{!importServiceId && <option value="">Select a registered service</option>}{services.data?.filter((service) => service.enabled).map((service) => <option key={service.id} value={service.id}>{service.name} ({service.slug})</option>)}</select></label>
              <label className="mt-3 block text-sm">Source<select aria-label="Import source" value={importSource} onChange={(event) => setImportSource(event.target.value)} className="mt-2 h-11 w-full rounded-md border border-slate-700 bg-[#080d17] px-3"><option value="upload">Upload</option><option value="fixture">Fixture</option><option value="simulator">Simulator</option><option value="collector">Collector</option></select></label>
              <label className="mt-3 block text-sm">Source timezone<input value={sourceTimezone} onChange={(event) => setSourceTimezone(event.target.value)} className="mt-2 h-11 w-full rounded-md border border-slate-700 bg-[#080d17] px-3" /></label>

              {result && (
                <section className="mt-5 rounded-lg border border-slate-700 bg-slate-900/60 p-4" aria-live="polite">
                  <div className={`text-sm font-semibold ${outcome().tone}`}>{outcome().label}</div>
                  <div className="mt-2 break-all text-xs text-slate-500">Batch {result.batch_id}</div>
                  <dl className="mt-3 grid grid-cols-3 gap-2 text-center"><div className="rounded-md border border-slate-800 px-2 py-3"><dt className="text-xs text-slate-500">Accepted</dt><dd className="mt-1 text-lg font-semibold">{result.accepted}</dd></div><div className="rounded-md border border-slate-800 px-2 py-3"><dt className="text-xs text-slate-500">Rejected</dt><dd className="mt-1 text-lg font-semibold">{result.rejected}</dd></div><div className="rounded-md border border-slate-800 px-2 py-3"><dt className="text-xs text-slate-500">Duplicates</dt><dd className="mt-1 text-lg font-semibold">{result.duplicates}</dd></div></dl>
                  {result.sanitized_errors && result.sanitized_errors.length > 0 && <div className="mt-3"><div className="text-xs font-medium text-slate-400">Sanitized validation errors</div><div className="mt-2 max-h-40 overflow-y-auto rounded-md border border-slate-800 p-3"><ul className="space-y-2">{result.sanitized_errors.map((error, index) => <li key={index} className="break-words text-xs text-slate-400">{typeof error.line === "number" ? `Line ${error.line}: ` : ""}{String(error.message ?? error.code ?? "Invalid record")}</li>)}</ul></div></div>}
                  {result.rejected > 0 && selectedFile?.name.toLowerCase().endsWith(".jsonl") && <div className="mt-3 text-xs text-amber-200">For JSONL service identifier mismatches, select the registered service whose UUID, slug and environment match each record.</div>}
                </section>
              )}
            </div>
            <div className="flex shrink-0 justify-end gap-2 border-t border-slate-800 px-5 py-4">
              {result && <button type="button" onClick={() => {
                setResult(null);
                setImportError("");
                if (!isDemoMode) {
                  setSelectedFile(null);
                  setDemoFixture("");
                  if (fileInputRef.current) fileInputRef.current.value = "";
                }
              }} className="h-11 rounded-md border border-slate-700 px-3 text-sm">{isDemoMode ? "Import another sample" : "Import another file"}</button>}
              <button type="button" onClick={() => setShowImport(false)} className="h-11 rounded-md border border-slate-700 px-4 text-sm">Close</button>
              {!result && <button type="submit" disabled={importLogs.isPending || !selectedFile || !validFile(selectedFile) || !importServiceId} className="h-11 rounded-md bg-blue-600 px-4 text-sm font-medium disabled:cursor-not-allowed disabled:opacity-50">{importLogs.isPending ? "Importing..." : "Import"}</button>}
            </div>
          </form>
        </div>
      )}
    </AppShell>
  );
}
