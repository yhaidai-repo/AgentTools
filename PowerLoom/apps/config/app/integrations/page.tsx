import { readAdoSettings, readAzureUserAccount, readConfluenceView, readGitHubSettings, readReadAzureSettings, type AdoSettings, type GitHubSettings, type ReadAzureSettings } from "@powerloom/core";
import { AdoIntegrationForm } from "@/app/settings/AdoIntegrationForm";
import { ConfluenceForm } from "@/app/settings/ConfluenceForm";
import { GitHubForm } from "@/app/settings/GitHubForm";
import { DefaultSenderCard } from "@/app/settings/DefaultSenderCard";
import { MailCard } from "@/app/settings/MailCard";
import { ReadAzurePanel } from "@/app/settings/ReadAzurePanel";
import { RecordsProjectCard } from "@/app/settings/RecordsProjectCard";
import { TrustedAddressesCard } from "@/app/settings/TrustedAddressesCard";
import { NoVault } from "@/components/NoVault";
import { currentVault } from "@/lib/currentVault";
import { getDb } from "@/lib/db";
import { loadMail, loadSenders, loadTrusted } from "@/lib/mailSettings";
import { loadRecordsProject } from "@/lib/recordsProject";
import type { AdoIntegrationValues } from "@/models/AdoIntegrationValues";
import type { AzureResourceRow } from "@/models/AzureResourceRow";
import type { GitHubValues } from "@/models/GitHubValues";

export const dynamic = "force-dynamic";

// Azure DevOps, the Azure kinds agents read (moved here from Data), Confluence, Mail and GitHub, one card each on one page (user decision
// 2026-11-08: they were two tabs; Confluence became a per-vault integration 2026-11-09); each card has its integration's switch in its
// head and its Save at its foot.
export default async function IntegrationsPage() {
  const db = getDb();
  const current = await currentVault();

  if (!current) {
    return <NoVault title="Integrations" />;
  }

  const ado = await readAdoSettings(db, current);
  const github = await readGitHubSettings(db, current);
  const confluence = await readConfluenceView(db, current);
  const mail = await loadMail(current);
  const trusted = await loadTrusted();
  const senders = await loadSenders();
  const recordsProject = await loadRecordsProject();
  const azure = await readReadAzureSettings(db, current);

  return (
    <>
      <AdoIntegrationForm key={current} values={integrationValues(ado)} />
      <ReadAzurePanel key={`azure-${current}`} enabledKinds={azure.enabledKinds} account={await readAzureUserAccount(db, current)} subscription={azure.subscription} resources={azureResourceRows(azure)} />
      <ConfluenceForm key={`confluence-${current}-${confluence.usesFallback}`} values={confluence} />
      <MailCard key={`mail-${current}`} values={mail} />
      <TrustedAddressesCard trusted={trusted} />
      <RecordsProjectCard project={recordsProject} />
      <DefaultSenderCard senders={senders} />
      <GitHubForm key={`github-${current}-${github.owner}-${github.login}`} values={gitHubValues(github)} />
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

// What the page shows per Azure account.
function azureResourceRows(settings: ReadAzureSettings): AzureResourceRow[] {
  return settings.resources.map((resource) => ({ name: resource.name, kind: resource.kind, display: resource.display, enabled: resource.enabled }));
}
