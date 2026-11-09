import { loadSprintChoices } from "@powerloom/ado";
import { readCleanupSettings, readCurrentSprint, readGitHubCheckStatus, readImportSettings, readImportSourceActivity, readImportStatus, readPullRequestSettings, readSyncHandlers, readSyncSettings, readVault, type AdoSettings, type GitHubSettings, type RepoRow } from "@powerloom/core";
import type { PowerLoomDb } from "@powerloom/db";
import { isFlowInstalled } from "@/lib/appUrls";
import { CleanupSettingsForm } from "./CleanupSettingsForm";
import { ImportSettingsForm } from "./ImportSettingsForm";
import { ImportStatus } from "./ImportStatus";
import { RetentionCard } from "./OperationsCards";
import { PullRequestSettingsForm } from "./PullRequestSettingsForm";
import { SettingsForm } from "./SettingsForm";

// Each sync of an integration that is configured (user decisions 2026-10-06, 2026-10-26: Azure DevOps' PBI sync and mail
// import; one Pull requests card for Azure DevOps and GitHub, their enabled repos as chips), and the artefact cleanup,
// which needs neither.
export async function SyncTab({ db, current, ado, github, repos }: { db: PowerLoomDb; current: string; ado: AdoSettings | null; github: GitHubSettings | null; repos: RepoRow[] }) {
  return (
    <>
      {ado ? <AdoSyncs db={db} current={current} ado={ado} /> : <p className="quiet-line">PBI sync and mail import need the Azure DevOps integration: set it up on the Integrations page.</p>}
      {ado || github ? <PullRequestsCard db={db} current={current} ado={ado} github={github} repos={repos} /> : <p className="quiet-line">Pull requests need Azure DevOps or GitHub: set one up on the Integrations page.</p>}
      <CleanupSettingsForm key={`cleanup-${current}`} settings={await readCleanupSettings(db, current)} />
      <RetentionCard />
    </>
  );
}

async function PullRequestsCard({ db, current, ado, github, repos }: { db: PowerLoomDb; current: string; ado: AdoSettings | null; github: GitHubSettings | null; repos: RepoRow[] }) {
  const vault = (await readVault(db, current))!;
  const enabled = repos.filter((row) => !row.excluded);
  const adoNames = ado ? enabled.filter((row) => row.kind === "ado").map((row) => row.name) : [];
  const gitHubNames = github ? enabled.filter((row) => row.kind === "github").map((row) => `${row.adoProject}/${row.name}`) : [];
  const gitHubCheck = github ? { status: await readGitHubCheckStatus(db, current) } : null;

  const handlers = await readSyncHandlers(db, current);

  return <PullRequestSettingsForm key={`prs-${current}`} enabled={vault.features.pullRequests} settings={await readPullRequestSettings(db, current)} repoNames={[...adoNames, ...gitHubNames]} gitHubCheck={gitHubCheck} handler={handlers.pr} flowInstalled={isFlowInstalled()} />;
}

async function AdoSyncs({ db, current, ado }: { db: PowerLoomDb; current: string; ado: AdoSettings }) {
  const vault = (await readVault(db, current))!;
  const sync = await readSyncSettings(db, current);
  const handlers = await readSyncHandlers(db, current);
  const importStatus = <ImportStatus status={await readImportStatus(db, current)} activity={await readImportSourceActivity(db, current)} />;

  return (
    <>
      <SettingsForm key={current} enabled={vault.features.adoSync} sync={sync} sprintOptions={await loadSprintChoices(ado)} currentSprint={await readCurrentSprint(db, current)} handler={handlers.ado} flowInstalled={isFlowInstalled()} />
      <ImportSettingsForm key={`import-${current}`} enabled={vault.features.mailSync} importFolder={vault.importFolder} inboxPath={process.env.IMPORT_INBOX_PATH ?? "the import inbox"} settings={await readImportSettings(db, current)} status={importStatus} />
    </>
  );
}
