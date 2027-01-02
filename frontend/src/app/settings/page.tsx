"use client";

import { AppShell } from "@/components/app-shell";
import { useAuth } from "@/lib/auth";
import { formatUtc } from "@/lib/time";
import { isDemoMode } from "@/lib/mode";
import { useState } from "react";

export default function SettingsPage() {
  const { user, resetDemo } = useAuth();
  const [resetting, setResetting] = useState(false);
  return (
    <AppShell>
      {!user ? (
        <div className="grid min-h-64 place-items-center text-sm text-slate-400" role="status">Loading session...</div>
      ) : (
        <>
      <div className="mb-5"><h1 className="text-2xl font-semibold">Settings</h1><p className="mt-1 text-sm text-slate-500">Safe local session and environment details</p></div>
      <div className="grid gap-5 lg:grid-cols-2">
        <section className="rounded-lg border border-slate-800 bg-[#0b111d] p-5"><h2 className="text-sm font-semibold">Profile</h2><dl className="mt-4 space-y-3 text-sm"><div className="flex justify-between gap-3 border-b border-slate-800/70 pb-3"><dt className="text-slate-500">Name</dt><dd>{user.display_name}</dd></div><div className="flex justify-between gap-3 border-b border-slate-800/70 pb-3"><dt className="text-slate-500">Email</dt><dd>{user.email}</dd></div><div className="flex justify-between gap-3 border-b border-slate-800/70 pb-3"><dt className="text-slate-500">Role</dt><dd>{user.role}</dd></div><div className="flex justify-between gap-3"><dt className="text-slate-500">Last login</dt><dd>{formatUtc(user.last_login_at)}</dd></div></dl></section>
        <section className="rounded-lg border border-slate-800 bg-[#0b111d] p-5">
          <h2 className="text-sm font-semibold">{isDemoMode ? "Demo environment" : "Local environment"}</h2>
          <dl className="mt-4 space-y-3 text-sm">
            <div className="flex justify-between gap-3 border-b border-slate-800/70 pb-3"><dt className="text-slate-500">Mode</dt><dd>{isDemoMode ? "Recorded public replay" : "Local live"}</dd></div>
            {isDemoMode ? (
              <>
                <div className="flex justify-between gap-3 border-b border-slate-800/70 pb-3"><dt className="text-slate-500">Data</dt><dd>Synthetic fixtures</dd></div>
                <div className="flex justify-between gap-3 border-b border-slate-800/70 pb-3"><dt className="text-slate-500">Permissions</dt><dd>Simulated role UI</dd></div>
                <div className="flex justify-between gap-3"><dt className="text-slate-500">AI and actions</dt><dd>No live inference</dd></div>
              </>
            ) : (
              <>
                <div className="flex justify-between gap-3 border-b border-slate-800/70 pb-3"><dt className="text-slate-500">Frontend</dt><dd>Local Next.js console</dd></div>
                <div className="flex justify-between gap-3 border-b border-slate-800/70 pb-3"><dt className="text-slate-500">Backend</dt><dd>Local FastAPI service</dd></div>
                <div className="flex justify-between gap-3"><dt className="text-slate-500">Authentication</dt><dd>HttpOnly cookie session</dd></div>
              </>
            )}
          </dl>
          {isDemoMode && (
            <button
              type="button"
              disabled={resetting}
              onClick={() => {
                if (!window.confirm("Reset the public demo? Synthetic modifications will be cleared.")) return;
                setResetting(true);
                void resetDemo().finally(() => setResetting(false));
              }}
              className="mt-5 h-10 w-full rounded-md border border-slate-700 text-sm text-slate-300 hover:border-slate-600 disabled:opacity-60"
            >
              {resetting ? "Resetting..." : "Reset demo"}
            </button>
          )}
        </section>
      </div>
        </>
      )}
    </AppShell>
  );
}
