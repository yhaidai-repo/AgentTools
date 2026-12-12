import type { Metadata } from "next";
import type { ReactNode } from "react";
import { ActivityBar, AdminMailPopup, AppHeader, ConfirmHost, NoticeStack, UpdatePopup, VaultSelect, VaultsDialog } from "@powerloom/ui";
import { cachedChatLauncherState } from "@powerloom/client";
import { freeVaultFolders, vaultsRootText } from "@powerloom/ui/server";
import { openChatServerAction } from "@/app/chat/actions";
import { dismissNotificationAction } from "@/app/notificationActions";
import { dismissReplacedEditsAction, requestUpdateAction } from "@/app/updateActions";
import { addVaultServerAction, removeVaultServerAction } from "@/app/vaults/actions";
import { NavLinks } from "@/components/NavLinks";
import { configUrl } from "@/lib/configUrl";
import { vaultChoice } from "@/lib/currentVault";
import { powerloom } from "@/lib/powerloom";
import { webUrl } from "@/lib/webUrl";
import "@powerloom/ui/station-line.css";
import "@powerloom/ui/chrome-controls.css";
import "@powerloom/ui/chrome-panels.css";
import "@powerloom/ui/chrome-lists.css";
import "@powerloom/ui/work-header.css";
import "@powerloom/ui/chrome-text.css";
import "@powerloom/ui/vault-switch.css";
import "@powerloom/ui/runs.css";
import "@powerloom/ui/tasks.css";
import "@powerloom/ui/results.css";
import "@powerloom/ui/recordings.css";
import "@xyflow/react/dist/style.css";
import "@powerloom/ui/app-base.css";
import "@powerloom/ui/app-shell.css";
import "@powerloom/ui/activity.css";
import "@powerloom/ui/form-fields.css";
import "@powerloom/ui/page-controls.css";
import "@powerloom/ui/update-popup.css";
import "@powerloom/ui/pbi-page.css";
import "./styles/flow.css";
import "./styles/agent-card.css";
import "./styles/workspace.css";
import "./styles/canvas.css";
import "./styles/palette.css";
import "./styles/tasks-flow.css";
import "./styles/executions-cards.css";

export const metadata: Metadata = {
  title: "PowerLoom Flow",
  description: "Agent workflows on a canvas",
};

const FONTS_URL = "https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500&display=swap";

// Flow's own header (design decision: each app has its own header with external links to the others). The vault is the
// one the web app selected (its cookie, shared on 127.0.0.1); the switch stays there.
export default async function RootLayout({ children }: { children: ReactNode }) {
  const { vaults, current } = await vaultChoice();
  const [freeFolders, launcher] = await Promise.all([freeVaultFolders(vaults), cachedChatLauncherState(powerloom)]);

  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link rel="stylesheet" href={FONTS_URL} />
      </head>
      <body>
        <ActivityBar />
        <AppHeader
          homeHref="/"
          appName="Flow"
          nav={<NavLinks webUrl={webUrl()} configUrl={configUrl()} />}
          vaultSwitch={<VaultSelect vaults={vaults} current={current} dialog={<VaultsDialog vaults={vaults} vaultsRoot={vaultsRootText()} freeFolders={freeFolders} launcher={launcher} addVault={addVaultServerAction} removeVault={removeVaultServerAction} openChat={openChatServerAction} />} />}
        />
        <main>{children}</main>
        <ConfirmHost />
        <NoticeStack>
          <UpdatePopup requestUpdate={requestUpdateAction} dismissReplacedEdits={dismissReplacedEditsAction} managementUrl={webUrl()} />
          <AdminMailPopup vault={current} dismissNotification={dismissNotificationAction} />
        </NoticeStack>
      </body>
    </html>
  );
}
