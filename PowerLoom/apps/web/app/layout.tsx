import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { VaultSelect, VaultsDialog } from "@powerloom/ui";
import { ActivityBar } from "@/components/ActivityBar";
import { ConfirmHost } from "@/components/ConfirmHost";
import { NavLinks } from "@/components/NavLinks";
import { ContinueChat } from "@/components/ContinueChat";
import { configUrl } from "@/lib/configUrl";
import { vaultChoice } from "@/lib/currentVault";
import { flowUrl } from "@/lib/flowUrl";
import "@powerloom/ui/station-line.css";
import "@powerloom/ui/chrome-controls.css";
import "@powerloom/ui/chrome-panels.css";
import "@powerloom/ui/chrome-lists.css";
import "@powerloom/ui/chrome-text.css";
import "@powerloom/ui/vault-switch.css";
import "./globals.css";
import "@powerloom/ui/page-controls.css";
import "./styles/shell.css";
import "./styles/panels.css";
import "./styles/dashboard.css";
import "./styles/pbis.css";
import "./styles/pbi-page.css";
import "@powerloom/ui/form-fields.css";
import "./styles/forms.css";
import "@powerloom/ui/tasks.css";
import "./styles/reviews.css";
import "./styles/vault.css";
import "@powerloom/ui/runs.css";
import "./styles/agents.css";
import "@powerloom/ui/results.css";

export const metadata: Metadata = {
  title: "PowerLoom Management",
  description: "Backlog, tasks, reviews, vault and agents",
};

const FONTS_URL = "https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500&display=swap";

// The frame of every page: the floating top menu (user decision 2026-10-18: a see-through pill with the page links and
// the vault switcher, no logo yet) over the page.
export default async function RootLayout({ children }: { children: ReactNode }) {
  const { vaults, current } = await vaultChoice();

  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link rel="stylesheet" href={FONTS_URL} />
      </head>
      <body className="ui-views">
        <ActivityBar />
        <div className="bar-wrap">
          <header className="bar">
            <Link href="/dashboard" className="brand">PowerLoom Management</Link>
            <span className="bar-sep" />
            <NavLinks flowUrl={flowUrl()} configUrl={configUrl()} />
            <span className="bar-sep" />
            <VaultSelect vaults={vaults} current={current} dialog={<VaultsDialog vaults={vaults} configUrl={configUrl()} rowAction={(vault) => <ContinueChat target={{ kind: "vault", vault }} verb="Configure" />} />} />
          </header>
        </div>
        <main>{children}</main>
        <ConfirmHost />
      </body>
    </html>
  );
}
