import type { Metadata } from "next";
import type { ReactNode } from "react";
import { chatLauncherState } from "@powerloom/client";
import { ActivityBar, AppHeader, UpdatePopup, VaultsDialog } from "@powerloom/ui";
import { freeVaultFolders, vaultsRootText } from "@powerloom/ui/server";
import { openChatServerAction } from "@/app/chat/actions";
import { dismissReplacedEditsAction, requestUpdateAction } from "@/app/updateActions";
import { addVaultServerAction, removeVaultServerAction } from "@/app/vaults/actions";
import { EnvLine } from "@/components/EnvLine";
import { NavLinks } from "@/components/NavLinks";
import { VaultButton } from "@/components/VaultButton";
import { flowUrl, managementUrl } from "@/lib/appUrls";
import { vaultChoice } from "@/lib/currentVault";
import { getDb } from "@/lib/db";
import { powerloom } from "@/lib/powerloom";
import { settingsMarks } from "@/lib/settingsMarks";
import "@powerloom/ui/chrome-controls.css";
import "@powerloom/ui/chrome-panels.css";
import "@powerloom/ui/chrome-lists.css";
import "@powerloom/ui/chrome-text.css";
import "@powerloom/ui/app-base.css";
import "@powerloom/ui/app-shell.css";
import "@powerloom/ui/activity.css";
import "@powerloom/ui/vault-switch.css";
import "@powerloom/ui/form-fields.css";
import "@powerloom/ui/page-controls.css";
import "@powerloom/ui/update-popup.css";
import "./styles/settings.css";
import "./styles/cleanup.css";

export const metadata: Metadata = {
  title: "PowerLoom Configuration",
  description: "Integrations, data access, shared agent settings and vaults",
};

const FONTS_URL = "https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500&display=swap";

// The Configuration app's own header (design: each app has its own header with external links to the others): its pages
// are the header's links, with their status marks read once here. The vault shown is the one picked in the other apps (the
// cookie is shared on 127.0.0.1); the button only opens the Vaults dialog, where vaults are added and removed.
export default async function RootLayout({ children }: { children: ReactNode }) {
  const { vaults, current } = await vaultChoice();
  const marks = current ? await settingsMarks(getDb(), current) : {};

  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link rel="stylesheet" href={FONTS_URL} />
      </head>
      <body className="ui-views">
        <ActivityBar />
        <AppHeader
          homeHref="/integrations"
          appName="Configuration"
          nav={<NavLinks marks={marks} managementUrl={managementUrl()} flowUrl={flowUrl()} />}
          vaultSwitch={<VaultButton current={current} dialog={<VaultsDialog vaults={vaults} vaultsRoot={vaultsRootText()} freeFolders={await freeVaultFolders(vaults)} launcher={await chatLauncherState(powerloom)} addVault={addVaultServerAction} removeVault={removeVaultServerAction} openChat={openChatServerAction} />} />}
        />
        <main>
          {children}
          <EnvLine />
        </main>
        <UpdatePopup requestUpdate={requestUpdateAction} dismissReplacedEdits={dismissReplacedEditsAction} managementUrl={managementUrl()} />
      </body>
    </html>
  );
}
