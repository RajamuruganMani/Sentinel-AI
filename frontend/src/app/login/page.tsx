"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Activity, Eye, EyeOff } from "lucide-react";
import { useAuth } from "@/lib/auth";
import { ApiError } from "@/lib/api";

export default function LoginPage() {
  const { user, loading, login, sessionExpired, clearSessionExpired } = useAuth();
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!loading && user) router.replace("/");
  }, [loading, user, router]);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError("");
    clearSessionExpired();
    if (!email.trim()) return setError("Enter your email address.");
    if (password.length < 8) return setError("Enter a valid password.");
    setSubmitting(true);
    try {
      await login(email.trim(), password);
      router.replace("/");
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : "Sign-in could not be completed.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="grid min-h-screen place-items-center bg-[#080d17] px-5">
      <section className="w-full max-w-[420px]">
        <div className="mb-8 flex items-center gap-3">
          <div className="grid h-10 w-10 place-items-center rounded-md border border-blue-500/30 bg-blue-500/10 text-blue-400">
            <Activity size={21} />
          </div>
          <div><h1 className="text-lg font-semibold">Sentinel AI</h1><p className="text-xs text-slate-500">Local incident console</p></div>
        </div>
        <form onSubmit={submit} className="rounded-lg border border-slate-800 bg-[#0b111d] p-6" noValidate>
          <h2 className="text-xl font-semibold">Sign in</h2>
          <p className="mt-1 text-sm text-slate-500">Use a locally provisioned account.</p>
          {sessionExpired && !error && (
            <div className="mt-4 rounded border border-amber-500/20 bg-amber-500/5 px-3 py-2 text-sm text-amber-200" role="status">
              Your session ended when the backend restarted. Sign in again.
            </div>
          )}
          {error && <div className="mt-4 rounded border border-red-500/20 bg-red-500/5 px-3 py-2 text-sm text-red-300" role="alert">{error}</div>}
          <label className="mt-6 block text-sm text-slate-300" htmlFor="email">Email</label>
          <input id="email" type="email" autoComplete="username" value={email} onChange={(event) => setEmail(event.target.value)}
            className="mt-2 h-11 w-full rounded-md border border-slate-700 bg-[#080d17] px-3 text-sm outline-none focus:border-blue-500" />
          <label className="mt-4 block text-sm text-slate-300" htmlFor="password">Password</label>
          <div className="relative mt-2">
            <input id="password" type={showPassword ? "text" : "password"} autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)}
              className="h-11 w-full rounded-md border border-slate-700 bg-[#080d17] px-3 pr-11 text-sm outline-none focus:border-blue-500" />
            <button type="button" onClick={() => setShowPassword((value) => !value)} className="absolute inset-y-0 right-0 grid w-11 place-items-center text-slate-500" aria-label={showPassword ? "Hide password" : "Show password"}>
              {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
            </button>
          </div>
          <button type="submit" disabled={submitting} className="mt-6 h-11 w-full rounded-md bg-blue-600 text-sm font-medium text-white hover:bg-blue-500 disabled:opacity-60">
            {submitting ? "Signing in..." : "Sign in"}
          </button>
        </form>
      </section>
    </main>
  );
}
