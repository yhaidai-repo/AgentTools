"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { AppLinks } from "@powerloom/ui";

const PAGES = [
  { href: "/dashboard", label: "Dashboard" },
  { href: "/pbis", label: "Backlog" },
  { href: "/tasks", label: "Tasks" },
  { href: "/reviews", label: "Reviews" },
  { href: "/vault", label: "Vault" },
  { href: "/agents", label: "Agents" },
  { href: "/problem-reports", label: "Problem reports" },
];

// The top menu's page links; the page you are on (or one of its sub-pages) is the lit pill. The Flow and Configuration
// apps (each with its own header, design powerloom-flow 2026-11-03) are external links at the end.
export function NavLinks({ flowUrl, configUrl }: { flowUrl: string; configUrl: string }) {
  const pathname = usePathname();

  return (
    <nav className="bar-nav">
      {PAGES.map((page) => (
        <Link key={page.href} href={page.href} className={isOn(pathname, page.href) ? "active" : undefined}>{page.label}</Link>
      ))}
      <AppLinks flowUrl={flowUrl} configUrl={configUrl} />
    </nav>
  );
}

function isOn(pathname: string, href: string): boolean {
  return pathname === href || pathname.startsWith(`${href}/`);
}
