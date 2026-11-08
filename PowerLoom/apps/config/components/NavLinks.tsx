"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { AppLinks } from "@powerloom/ui";
import { SETTINGS_PAGES, type SettingsMarks } from "@/lib/settingsPages";
import type { SettingsTabMark } from "@/models/SettingsTabMark";

// The header's own pages (lit pill = the page you are on; a dot says whether its feature is on and pulses amber when
// something there needs a look, the Repos count says how many repos are enabled) and the external links into the other apps.
export function NavLinks({ marks, managementUrl, flowUrl }: { marks: SettingsMarks; managementUrl: string; flowUrl: string }) {
  const pathname = usePathname();

  return (
    <nav className="bar-nav">
      {SETTINGS_PAGES.map((page) => (
        <Link key={page.key} href={`/${page.key}`} className={isOn(pathname, `/${page.key}`) ? "active" : undefined}>
          <MarkedLabel label={page.label} mark={marks[page.key]} />
        </Link>
      ))}
      <AppLinks managementUrl={managementUrl} flowUrl={flowUrl} />
    </nav>
  );
}

function MarkedLabel({ label, mark }: { label: string; mark: SettingsTabMark | undefined }) {
  return (
    <>
      {mark?.dot && <span className={`dot ${mark.dot}`} />}
      {label}
      {mark?.count && <b className="seg-count">{mark.count}</b>}
    </>
  );
}

function isOn(pathname: string, href: string): boolean {
  return pathname === href || pathname.startsWith(`${href}/`);
}
