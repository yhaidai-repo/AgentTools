import Link from "next/link";
import type { ReactNode } from "react";

interface AppHeaderProps {
  homeHref: string;
  appName: string;
  nav: ReactNode;
  vaultSwitch: ReactNode;
}

// The one header of all three apps (Management, Flow, Configuration). The ui-views scope on the wrapper gives the vault
// menu its shared styles without putting the scope on the whole page.
export function AppHeader({ homeHref, appName, nav, vaultSwitch }: AppHeaderProps) {
  return (
    <div className="bar-wrap ui-views">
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
