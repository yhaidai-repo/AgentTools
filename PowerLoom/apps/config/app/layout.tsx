import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { AppLinks, VaultSelect } from "@powerloom/ui";
import { VaultsDialog } from "@/components/VaultsDialog";
import { flowUrl, managementUrl } from "@/lib/appUrls";
import { vaultChoice } from "@/lib/currentVault";
import { freeVaultFolders } from "@/lib/freeVaultFolders";
import { vaultsHostRoot } from "@/lib/vaultsHostRoot";
import "@powerloom/ui/chrome-controls.css";
import "@powerloom/ui/chrome-panels.css";
import "@powerloom/ui/chrome-lists.css";
import "@powerloom/ui/app-base.css";
import "@powerloom/ui/app-shell.css";
import "@powerloom/ui/vault-switch.css";
import "@powerloom/ui/form-fields.css";
import "@powerloom/ui/page-controls.css";
import "./styles/settings.css";

export const metadata: Metadata = {
  title: "PowerLoom Configuration",
  description: "Integrations, data access, shared agent settings and vaults",
};

const FONTS_URL = "https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500&display=swap";

// The Configuration app's own header (design: each app has its own header with external links to the others). The vault
// switch is the one of the other apps: the cookie is shared on 127.0.0.1, and adding or removing vaults is here.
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
        <div className="bar-wrap">
          <header className="bar">
            <Link href="/settings" className="brand">PowerLoom <span className="brand-app">Configuration</span></Link>
            <span className="bar-sep" />
            <nav className="bar-nav">
              <AppLinks managementUrl={managementUrl()} flowUrl={flowUrl()} />
            </nav>
            <span className="bar-sep" />
            <VaultSelect vaults={vaults} current={current} dialog={<VaultsDialog vaults={vaults} vaultsRoot={vaultsHostRoot() ?? "the vaults root"} freeFolders={await freeVaultFolders(vaults)} />} />
          </header>
        </div>
        <main>{children}</main>
      </body>
    </html>
  );
}
