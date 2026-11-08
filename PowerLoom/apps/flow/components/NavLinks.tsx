"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { AppLinks } from "@powerloom/ui";

const PAGES = [
  { href: "/", label: "Flows" },
  { href: "/executions", label: "Executions" },
  { href: "/runs", label: "Runs" },
  { href: "/tasks", label: "Tasks" },
];

// The header's own pages (lit pill = the page you are on) and the external links into the other apps.
export function NavLinks({ webUrl, configUrl }: { webUrl: string; configUrl: string }) {
  const pathname = usePathname();

  return (
    <nav className="bar-nav">
      {PAGES.map((page) => (
        <Link key={page.href} href={page.href} className={isOn(pathname, page.href) ? "active" : undefined}>{page.label}</Link>
      ))}
      <AppLinks managementUrl={webUrl} configUrl={configUrl} />
    </nav>
  );
}

function isOn(pathname: string, href: string): boolean {
  return href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);
}
