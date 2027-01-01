"use client";

import { AppShell } from "@/components/app-shell";
import { useAuth } from "@/lib/auth";
import { formatUtc } from "@/lib/time";

export default function SettingsPage() {
  const { user } = useAuth();
  return (
    <AppShell>
      {!user ? (
        <div className="grid min-h-64 place-items-center text-sm text-slate-400" role="status">Loading session...</div>
      ) : (
        <>
      <div className="mb-5"><h1 className="text-2xl font-semibold">Settings</h1><p className="mt-1 text-sm text-slate-500">Safe local session and environment details</p></div>
      <div className="grid gap-5 lg:grid-cols-2">
        <section className="rounded-lg border border-slate-800 bg-[#0b111d] p-5"><h2 className="text-sm font-semibold">Profile</h2><dl className="mt-4 space-y-3 text-sm"><div className="flex justify-between gap-3 border-b border-slate-800/70 pb-3"><dt className="text-slate-500">Name</dt><dd>{user.display_name}</dd></div><div className="flex justify-between gap-3 border-b border-slate-800/70 pb-3"><dt className="text-slate-500">Email</dt><dd>{user.email}</dd></div><div className="flex justify-between gap-3 border-b border-slate-800/70 pb-3"><dt className="text-slate-500">Role</dt><dd>{user.role}</dd></div><div className="flex justify-between gap-3"><dt className="text-slate-500">Last login</dt><dd>{formatUtc(user.last_login_at)}</dd></div></dl></section>
        <section className="rounded-lg border border-slate-800 bg-[#0b111d] p-5"><h2 className="text-sm font-semibold">Local environment</h2><dl className="mt-4 space-y-3 text-sm"><div className="flex justify-between gap-3 border-b border-slate-800/70 pb-3"><dt className="text-slate-500">Application</dt><dd>Local live</dd></div><div className="flex justify-between gap-3 border-b border-slate-800/70 pb-3"><dt className="text-slate-500">Frontend</dt><dd>http://localhost:3000</dd></div><div className="flex justify-between gap-3 border-b border-slate-800/70 pb-3"><dt className="text-slate-500">Backend</dt><dd>http://127.0.0.1:8000</dd></div><div className="flex justify-between gap-3"><dt className="text-slate-500">Authentication</dt><dd>HttpOnly cookie session</dd></div></dl></section>
      </div>
        </>
      )}
    </AppShell>
  );
}
