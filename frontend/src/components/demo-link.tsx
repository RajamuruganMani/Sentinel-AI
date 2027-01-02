"use client";

import Link from "next/link";
import type { AnchorHTMLAttributes } from "react";
import { isDemoMode } from "@/lib/mode";

interface DemoLinkProps extends AnchorHTMLAttributes<HTMLAnchorElement> {
  href: string;
}

function staticDemoHref(href: string): string {
  const [pathname, query] = href.split("?", 2);
  const normalizedPath = pathname === "/" ? "/" : `${pathname.replace(/\/+$/, "")}/`;
  return `/Sentinel-AI${normalizedPath}${query ? `?${query}` : ""}`;
}

export function DemoLink({ href, ...props }: DemoLinkProps) {
  if (isDemoMode) return <a href={staticDemoHref(href)} {...props} />;
  return <Link href={href} {...props} />;
}
