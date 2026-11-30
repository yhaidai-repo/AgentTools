import { readAdoSettings, readAzureUserAccount, readConfluenceView, readGitHubSettings, readGoogleCalendarSettings, readGoogleDriveSettings, readReadAzureSettings, type AdoSettings, type GitHubSettings } from "@powerloom/core";
import { SkeletonPanels } from "@powerloom/ui";
import { Suspense } from "react";
import { AdoIntegrationForm } from "@/app/settings/AdoIntegrationForm";
import { ConfluenceForm } from "@/app/settings/ConfluenceForm";
import { GitHubForm } from "@/app/settings/GitHubForm";
import { ReadAzurePanel } from "@/app/settings/ReadAzurePanel";
import { ConnectGate } from "@/components/ConnectGate";
import { NoVault } from "@/components/NoVault";
import { INTEGRATION_AZURE_KINDS } from "@/lib/azureKindPages";
import { azureResourceRows } from "@/lib/azureResourceRows";
import { currentVault } from "@/lib/currentVault";
import { getDb } from "@/lib/db";
import { ADO_DESCRIPTION, GITHUB_DESCRIPTION } from "@/lib/integrationDescriptions";
import type { AdoIntegrationValues } from "@/models/AdoIntegrationValues";
import type { GitHubValues } from "@/models/GitHubValues";
import { MailAndGoogle } from "./MailAndGoogle";

export const dynamic = "force-dynamic";

type SearchParams = Promise<{ drive?: string }>;

// Azure DevOps, Azure access and Service Bus, Confluence, Mail, the Google block (client, account, Gmail mailboxes) and GitHub, one card each on one page (user decision
// 2026-11-08: they were two tabs; Confluence became a per-vault integration 2026-11-09; 2026-11-29: Cosmos DB and Mongo went to
// Data, the trusted addresses to the Mail sync card on Sync, and the Google account came here); each card has its integration's
// switch in its head and its Save at its foot. ?drive= carries the line on how the Google sign-in went.
// The settings are read together; the Mail and Google cards, which wait for PowerLoom's API, stream in behind a skeleton.
export default async function IntegrationsPage({ searchParams }: { searchParams: SearchParams }) {
  const db = getDb();
  const current = await currentVault();

  if (!current) {
    return <NoVault title="Integrations" />;
  }

  const [ado, github, confluence, azure, drive, calendar, account, { drive: driveMessage }] = await Promise.all([
    readAdoSettings(db, current),
    readGitHubSettings(db, current),
    readConfluenceView(db, current),
    readReadAzureSettings(db, current),
    readGoogleDriveSettings(db, current),
    readGoogleCalendarSettings(db, current),
    readAzureUserAccount(db, current),
    searchParams,
  ]);

  return (
    <>
      <ConnectGate key={`ado-${current}`} title="Azure DevOps" description={ADO_DESCRIPTION} isConnected={ado !== null}>
        <AdoIntegrationForm values={integrationValues(ado)} />
      </ConnectGate>
      <ReadAzurePanel key={`azure-${current}`} kinds={INTEGRATION_AZURE_KINDS} enabledKinds={azure.enabledKinds} resources={azureResourceRows(azure)} account={account} subscription={azure.subscription} />
      <ConfluenceForm key={`confluence-${current}-${confluence.usesFallback}`} values={confluence} />
      <Suspense fallback={<SkeletonPanels count={2} height={180} />}>
        <MailAndGoogle vault={current} drive={drive} calendar={calendar} message={driveMessage ?? null} />
      </Suspense>
      <ConnectGate key={`github-${current}-${github.owner}-${github.login}`} title="GitHub" description={GITHUB_DESCRIPTION} isConnected={github.token.length > 0}>
        <GitHubForm values={gitHubValues(github)} />
      </ConnectGate>
    </>
  );
}

// The browser never gets the token, only whether one is saved.
function gitHubValues(github: GitHubSettings): GitHubValues {
  return { enabled: github.enabled, owner: github.owner, login: github.login, hasToken: github.token.length > 0 };
}

function integrationValues(ado: AdoSettings | null): AdoIntegrationValues {
  return { enabled: ado?.enabled ?? false, orgUrl: ado?.orgUrl ?? "", project: ado?.project ?? "", team: ado?.team ?? "", user: ado?.user ?? "", hasPat: !!ado?.pat };
}
