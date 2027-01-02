"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import {
  Activity,
  ChevronLeft,
  FileText,
  Github,
  LayoutDashboard,
  LogOut,
  Menu,
  Server,
  Settings,
  ShieldAlert,
  X,
} from "lucide-react";
import { useAuth } from "@/lib/auth";
import { isDemoMode } from "@/lib/mode";
import { DemoLink } from "@/components/demo-link";

const nav = [
  { href: "/", label: "Overview", icon: LayoutDashboard },
  { href: "/incidents", label: "Incidents", icon: ShieldAlert },
  { href: "/logs", label: "Logs", icon: FileText },
  { href: "/services", label: "Services", icon: Server },
  { href: "/settings", label: "Settings", icon: Settings },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const { user, loading, logout, setDemoRole, resetDemo, demoResetMessage } = useAuth();
  const pathname = usePathname();
  const router = useRouter();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [resettingDemo, setResettingDemo] = useState(false);

  useEffect(() => {
    if (!loading && !user && !isDemoMode) router.replace("/login");
  }, [loading, user, router]);

  if (loading) {
    return (
      <main className="grid min-h-screen place-items-center bg-[#080d17]">
        <div className="text-sm text-slate-400" role="status">Checking local session...</div>
      </main>
    );
  }
  if (!user) return null;

  const closeMobile = () => setMobileOpen(false);
  const overviewHref = isDemoMode ? "/overview" : "/";
  const activePathname = isDemoMode
    ? pathname.replace(/^\/Sentinel-AI/, "").replace(/\/+$/, "") || "/"
    : pathname;
  const navigation = (
    <nav className="space-y-1 p-3" aria-label="Primary navigation">
      {nav.map((item) => {
        const href = isDemoMode && item.href === "/" ? overviewHref : item.href;
        const active = href === "/overview" ? activePathname === "/overview" : href === "/" ? activePathname === "/" : activePathname.startsWith(href);
        const Icon = item.icon;
        return (
          <DemoLink
            key={href}
            href={href}
            onClick={closeMobile}
            className={`flex min-h-11 items-center rounded-md px-3 text-sm transition-colors ${active ? "bg-blue-500/15 text-blue-300" : "text-slate-400 hover:bg-slate-800/70 hover:text-slate-100"}`}
            title={collapsed && !mobileOpen ? item.label : undefined}
            aria-current={active ? "page" : undefined}
          >
            <Icon size={17} className="shrink-0" />
            {(!collapsed || mobileOpen) && <span className="ml-3">{item.label}</span>}
          </DemoLink>
        );
      })}
    </nav>
  );

  return (
    <div className="min-h-dvh min-w-0 bg-[#080d17] text-slate-100 lg:h-dvh lg:overflow-hidden">
      {mobileOpen && <button type="button" className="fixed inset-0 z-40 bg-black/70 lg:hidden" aria-label="Close navigation" onClick={closeMobile} />}
      <aside className={`${collapsed ? "lg:w-[72px]" : "lg:w-[238px]"} fixed inset-y-0 left-0 z-50 w-[238px] border-r border-slate-800/90 bg-[#0b111d] transition-transform lg:z-20 ${mobileOpen ? "translate-x-0" : "-translate-x-full lg:translate-x-0"}`}>
        <div className="flex h-16 items-center border-b border-slate-800/90 px-4">
          <div className="grid h-8 w-8 shrink-0 place-items-center rounded-md border border-blue-500/30 bg-blue-500/10 text-blue-400">
            <Activity size={18} />
          </div>
          {(!collapsed || mobileOpen) && <div className="ml-3">
            <div className="text-sm font-semibold tracking-wide">Sentinel AI</div>
            <div className="mt-0.5 text-[10px] uppercase tracking-[0.18em] text-slate-500">{isDemoMode ? "Public demo" : "Local console"}</div>
          </div>}
          <button type="button" onClick={closeMobile} className="ml-auto grid h-10 w-10 place-items-center rounded-md text-slate-400 hover:bg-slate-800 lg:hidden" aria-label="Close navigation"><X size={18} /></button>
        </div>
        {navigation}
        <button
          type="button"
          onClick={() => setCollapsed((value) => !value)}
          className={`absolute ${isDemoMode ? "top-1/2 -translate-y-1/2" : "bottom-20"} right-[-13px] grid h-7 w-7 place-items-center rounded-full border border-slate-700 bg-[#111827] text-slate-400`}
          aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
        >
          <ChevronLeft size={14} className={collapsed ? "rotate-180" : ""} />
        </button>
        <div className="absolute inset-x-0 bottom-0 border-t border-slate-800/90 p-3">
          {(!collapsed || mobileOpen) && <div className="mb-2 px-1">
            <div className="truncate text-xs font-medium text-slate-200">{user.display_name}</div>
            <div className="mt-1 text-[11px] uppercase tracking-wider text-slate-500">{user.role}</div>
          </div>}
          {isDemoMode ? (
            <div className="space-y-2">
              {(!collapsed || mobileOpen) && (
                <>
                  <label className="block text-[11px] text-slate-500">
                    Demo role
                    <select
                      aria-label="Demo role"
                      value={user.role}
                      onChange={(event) => void setDemoRole(event.target.value as "ADMIN" | "DEVELOPER" | "VIEWER")}
                      className="mt-1 h-9 w-full rounded-md border border-slate-700 bg-[#080d17] px-2 text-xs text-slate-200"
                    >
                      <option value="ADMIN">Admin</option>
                      <option value="DEVELOPER">Developer</option>
                      <option value="VIEWER">Viewer</option>
                    </select>
                  </label>
                  <button
                    type="button"
                    disabled={resettingDemo}
                    onClick={() => {
                      if (!window.confirm("Reset the public demo? Synthetic modifications will be cleared.")) return;
                      setResettingDemo(true);
                      void resetDemo().finally(() => setResettingDemo(false));
                    }}
                    className="h-9 w-full rounded-md border border-slate-700 text-xs text-slate-300 hover:border-slate-600 disabled:opacity-60"
                  >
                    {resettingDemo ? "Resetting demo..." : "Reset demo"}
                  </button>
                </>
              )}
              <a
                href="https://github.com/RajamuruganMani/Sentinel-AI"
                target="_blank"
                rel="noopener noreferrer"
                aria-label="View repository"
                title="View repository"
                className={`flex h-9 items-center rounded-md text-xs text-slate-300 hover:bg-slate-800/70 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-400 ${collapsed && !mobileOpen ? "mx-auto w-9 justify-center" : "w-full px-3"}`}
              >
                <Github size={16} aria-hidden="true" />
                {(!collapsed || mobileOpen) && <span className="ml-3">View repository</span>}
              </a>
            </div>
          ) : (
            <button
              type="button"
              onClick={async () => {
                await logout();
                router.replace("/login");
              }}
              className="flex h-9 w-full items-center rounded-md px-3 text-sm text-slate-400 hover:bg-slate-800/70 hover:text-slate-100"
            >
              <LogOut size={16} />
              {(!collapsed || mobileOpen) && <span className="ml-3">Sign out</span>}
            </button>
          )}
        </div>
      </aside>
      <main className={`${collapsed ? "lg:ml-[72px]" : "lg:ml-[238px]"} min-w-0 min-h-dvh transition-[margin] lg:flex lg:h-dvh lg:min-h-0 lg:flex-col`}>
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between border-b border-slate-800/90 bg-[#080d17]/95 px-4 backdrop-blur md:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <button type="button" onClick={() => setMobileOpen(true)} className="grid h-10 w-10 shrink-0 place-items-center rounded-md border border-slate-700 text-slate-300 lg:hidden" aria-label="Open navigation"><Menu size={18} /></button>
            <div className="text-sm font-medium">{nav.find((item) => {
              const href = isDemoMode && item.href === "/" ? "/overview" : item.href;
              return href === "/overview" ? activePathname === "/overview" : href === "/" ? activePathname === "/" : activePathname.startsWith(href);
            })?.label ?? "Sentinel"}</div>
          </div>
          <div className="flex items-center gap-2 text-xs text-slate-500">
            <span className="h-2 w-2 rounded-full bg-emerald-500" aria-hidden="true" />
            {isDemoMode ? "Demo · Synthetic" : "Local"}
          </div>
        </header>
        <div className="mx-auto w-full max-w-[1440px] min-w-0 flex-1 p-5 md:p-8 lg:min-h-0 lg:overflow-y-auto">
          {demoResetMessage && <p className="mb-4 rounded-md border border-emerald-500/20 bg-emerald-500/5 px-4 py-2 text-sm text-emerald-200" role="status" aria-live="polite">{demoResetMessage}</p>}
          {children}
        </div>
      </main>
    </div>
  );
}
