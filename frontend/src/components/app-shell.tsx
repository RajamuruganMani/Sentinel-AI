"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import {
  Activity,
  ChevronLeft,
  FileText,
  LayoutDashboard,
  LogOut,
  Menu,
  Server,
  Settings,
  ShieldAlert,
  X,
} from "lucide-react";
import { useAuth } from "@/lib/auth";

const nav = [
  { href: "/", label: "Overview", icon: LayoutDashboard },
  { href: "/incidents", label: "Incidents", icon: ShieldAlert },
  { href: "/logs", label: "Logs", icon: FileText },
  { href: "/services", label: "Services", icon: Server },
  { href: "/settings", label: "Settings", icon: Settings },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const { user, loading, logout } = useAuth();
  const pathname = usePathname();
  const router = useRouter();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    if (!loading && !user) router.replace("/login");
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
  const navigation = (
    <nav className="space-y-1 p-3" aria-label="Primary navigation">
      {nav.map((item) => {
        const active = item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
        const Icon = item.icon;
        return (
          <Link
            key={item.href}
            href={item.href}
            onClick={closeMobile}
            className={`flex min-h-11 items-center rounded-md px-3 text-sm transition-colors ${active ? "bg-blue-500/15 text-blue-300" : "text-slate-400 hover:bg-slate-800/70 hover:text-slate-100"}`}
            title={collapsed && !mobileOpen ? item.label : undefined}
            aria-current={active ? "page" : undefined}
          >
            <Icon size={17} className="shrink-0" />
            {(!collapsed || mobileOpen) && <span className="ml-3">{item.label}</span>}
          </Link>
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
            <div className="mt-0.5 text-[10px] uppercase tracking-[0.18em] text-slate-500">Local console</div>
          </div>}
          <button type="button" onClick={closeMobile} className="ml-auto grid h-10 w-10 place-items-center rounded-md text-slate-400 hover:bg-slate-800 lg:hidden" aria-label="Close navigation"><X size={18} /></button>
        </div>
        {navigation}
        <button
          type="button"
          onClick={() => setCollapsed((value) => !value)}
          className="absolute bottom-20 right-[-13px] grid h-7 w-7 place-items-center rounded-full border border-slate-700 bg-[#111827] text-slate-400"
          aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
        >
          <ChevronLeft size={14} className={collapsed ? "rotate-180" : ""} />
        </button>
        <div className="absolute inset-x-0 bottom-0 border-t border-slate-800/90 p-3">
          {(!collapsed || mobileOpen) && <div className="mb-2 px-1">
            <div className="truncate text-xs font-medium text-slate-200">{user.display_name}</div>
            <div className="mt-1 text-[11px] uppercase tracking-wider text-slate-500">{user.role}</div>
          </div>}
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
        </div>
      </aside>
      <main className={`${collapsed ? "lg:ml-[72px]" : "lg:ml-[238px]"} min-w-0 min-h-dvh transition-[margin] lg:flex lg:h-dvh lg:min-h-0 lg:flex-col`}>
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between border-b border-slate-800/90 bg-[#080d17]/95 px-4 backdrop-blur md:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <button type="button" onClick={() => setMobileOpen(true)} className="grid h-10 w-10 shrink-0 place-items-center rounded-md border border-slate-700 text-slate-300 lg:hidden" aria-label="Open navigation"><Menu size={18} /></button>
            <div className="text-sm font-medium">{nav.find((item) => item.href === "/" ? pathname === "/" : pathname.startsWith(item.href))?.label ?? "Sentinel"}</div>
          </div>
          <div className="flex items-center gap-2 text-xs text-slate-500">
            <span className="h-2 w-2 rounded-full bg-emerald-500" aria-hidden="true" />
            Local
          </div>
        </header>
        <div className="mx-auto w-full max-w-[1440px] min-w-0 flex-1 p-5 md:p-8 lg:min-h-0 lg:overflow-y-auto">{children}</div>
      </main>
    </div>
  );
}
