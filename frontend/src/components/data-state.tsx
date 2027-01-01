import { AlertTriangle, LoaderCircle } from "lucide-react";

export function LoadingState({ label = "Loading..." }: { label?: string }) {
  return (
    <div className="flex min-h-32 items-center justify-center gap-2 text-sm text-slate-400" role="status">
      <LoaderCircle className="animate-spin" size={16} />
      {label}
    </div>
  );
}

export function ErrorState({ message }: { message: string }) {
  return (
    <div className="flex min-h-32 items-center justify-center gap-2 rounded-lg border border-red-500/20 bg-red-500/5 p-6 text-sm text-red-300" role="alert">
      <AlertTriangle size={16} />
      {message}
    </div>
  );
}

export function EmptyState({ label }: { label: string }) {
  return <div className="rounded-lg border border-dashed border-slate-700 px-6 py-10 text-center text-sm text-slate-500">{label}</div>;
}
