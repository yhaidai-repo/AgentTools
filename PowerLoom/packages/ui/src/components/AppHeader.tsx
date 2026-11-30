"use client";

import Link from "next/link";
import { type ReactNode, useLayoutEffect, useRef } from "react";
import { keepBarFitted } from "../lib/keepBarFitted";

interface AppHeaderProps {
  homeHref: string;
  appName: string;
  nav: ReactNode;
  vaultSwitch: ReactNode;
}

// The one header of all three apps (Management, Flow, Configuration). The ui-views scope on the wrapper gives the vault
// menu its shared styles without putting the scope on the whole page. The bar wraps its page links onto a second row
// only when they don't fit (keepBarFitted, measured before paint); until it has measured, a window under 1000px wraps
// (app-shell.css), so a page without script never overlaps.
export function AppHeader({ homeHref, appName, nav, vaultSwitch }: AppHeaderProps) {
  const wrap = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => keepBarFitted(wrap.current!), []);

  return (
    <div ref={wrap} className="bar-wrap ui-views">
      <header className="bar">
        <Link href={homeHref} className="brand">PowerLoom <span className="brand-app">{appName}</span></Link>
        <span className="bar-sep" />
        {nav}
        <span className="bar-sep" />
        <div className="bar-vault">{vaultSwitch}</div>
      </header>
    </div>
  );
}
