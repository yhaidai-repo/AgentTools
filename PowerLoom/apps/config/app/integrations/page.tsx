import { readAdoSettings, readConfluenceView, readGitHubSettings, type AdoSettings, type GitHubSettings } from "@powerloom/core";
import { AdoIntegrationForm } from "@/app/settings/AdoIntegrationForm";
import { ConfluenceForm } from "@/app/settings/ConfluenceForm";
import { GitHubForm } from "@/app/settings/GitHubForm";
import { MailCard } from "@/app/settings/MailCard";
import { NoVault } from "@/components/NoVault";
import { currentVault } from "@/lib/currentVault";
import { getDb } from "@/lib/db";
import { loadMail } from "@/lib/mailSettings";
import type { AdoIntegrationValues } from "@/models/AdoIntegrationValues";
import type { GitHubValues } from "@/models/GitHubValues";

export const dynamic = "force-dynamic";

// Azure DevOps, Confluence, Mail and GitHub, one card each on one page (user decision 2026-11-08: they were two tabs; Confluence
// became a per-vault integration 2026-11-09); each card has its integration's switch in its head and its Save at its foot.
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

  return (
    <>
      <AdoIntegrationForm key={current} values={integrationValues(ado)} />
      <ConfluenceForm key={`confluence-${current}-${confluence.usesFallback}`} values={confluence} />
      <MailCard key={`mail-${current}`} values={mail} />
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
