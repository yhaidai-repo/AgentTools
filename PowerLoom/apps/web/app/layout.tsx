import type { Metadata } from "next";
import type { ReactNode } from "react";
import { ActivityBar, AdminMailPopup, AppHeader, ConfirmHost, NoticeStack, UpdatePopup, VaultSelect, VaultsDialog } from "@powerloom/ui";
import { freeVaultFolders, vaultsRootText } from "@powerloom/ui/server";
import { openChatServerAction } from "@/app/chat/actions";
import { dismissNotificationAction } from "@/app/notificationActions";
import { dismissReplacedEditsAction, requestUpdateAction } from "@/app/updateActions";
import { addVaultServerAction, removeVaultServerAction } from "@/app/vaults/actions";
import { NavLinks } from "@/components/NavLinks";
import { chatLauncher } from "@/lib/chatLauncher";
import { configUrl } from "@/lib/configUrl";
import { vaultChoice } from "@/lib/currentVault";
import { flowUrl } from "@/lib/flowUrl";
import "@powerloom/ui/station-line.css";
import "@powerloom/ui/chrome-controls.css";
import "@powerloom/ui/chrome-panels.css";
import "@powerloom/ui/chrome-lists.css";
import "@powerloom/ui/work-header.css";
import "@powerloom/ui/chrome-text.css";
import "@powerloom/ui/vault-switch.css";
import "./globals.css";
import "@powerloom/ui/page-controls.css";
import "@powerloom/ui/app-shell.css";
import "@powerloom/ui/activity.css";
import "./styles/shell.css";
import "./styles/panels.css";
import "./styles/dashboard.css";
import "./styles/pbis.css";
import "./styles/pbi-page.css";
import "@powerloom/ui/pbi-page.css";
import "@powerloom/ui/form-fields.css";
import "./styles/forms.css";
import "@powerloom/ui/tasks.css";
import "./styles/reviews.css";
import "./styles/vault.css";
import "./styles/test-cases.css";
import "@powerloom/ui/runs.css";
import "@powerloom/ui/recordings.css";
import "./styles/agents.css";
import "./styles/tools.css";
import "@powerloom/ui/results.css";
import "./styles/skills.css";
import "@powerloom/ui/update-popup.css";

export const metadata: Metadata = {
  title: "PowerLoom Management",
  description: "Backlog, tasks, reviews, vault and agents",
};

const FONTS_URL = "https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500&display=swap";

// The frame of every page: the floating top menu (user decision 2026-10-18: a see-through pill with the page links and
// the vault switcher, no logo yet) over the page.
export default async function RootLayout({ children }: { children: ReactNode }) {
  const { vaults, current } = await vaultChoice();
  const [freeFolders, launcher] = await Promise.all([freeVaultFolders(vaults), chatLauncher()]);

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
          homeHref="/dashboard"
          appName="Management"
          nav={<NavLinks flowUrl={flowUrl()} configUrl={configUrl()} />}
          vaultSwitch={<VaultSelect vaults={vaults} current={current} dialog={<VaultsDialog vaults={vaults} vaultsRoot={vaultsRootText()} freeFolders={freeFolders} launcher={launcher} addVault={addVaultServerAction} removeVault={removeVaultServerAction} openChat={openChatServerAction} />} />}
        />
        <main>{children}</main>
        <ConfirmHost />
        <NoticeStack>
          <UpdatePopup requestUpdate={requestUpdateAction} dismissReplacedEdits={dismissReplacedEditsAction} />
          <AdminMailPopup vault={current} dismissNotification={dismissNotificationAction} />
        </NoticeStack>
      </body>
    </html>
  );
}
