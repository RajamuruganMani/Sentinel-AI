"use client";

import type { ReactNode } from "react";

export function DataTableRegion({
  children,
  label,
  className = "",
}: {
  children: ReactNode;
  label: string;
  className?: string;
}) {
  return (
    <section
      className={`min-w-0 overflow-auto rounded-lg border border-slate-800 bg-[#0b111d] ${className}`}
      aria-label={label}
      tabIndex={0}
    >
      {children}
    </section>
  );
}
