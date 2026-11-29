import { loadSprintChoices } from "@powerloom/ado";
import { readCleanupSettings, readCurrentSprint, readGitHubCheckStatus, readImportSettings, readOperationsView, readPullRequestSettings, readSyncSettings, readVault, readWorkHours, type AdoSettings, type GitHubSettings, type RepoRow } from "@powerloom/core";
import type { PowerLoomDb } from "@powerloom/db";
import { loadCleanupLastRun } from "@/lib/cleanupLastRun";
import { readCleanupUsage } from "@/lib/cleanupUsage";
import { logRetentionDaysOf } from "@/lib/logRetention";
import { loadLinkJob, loadMail, loadTrusted } from "@/lib/mailSettings";
import { timeZoneChoices } from "@/lib/timeZones";
import { CleanupSettingsForm } from "./CleanupSettingsForm";
import { ImportSettingsForm } from "./ImportSettingsForm";
import { ImportStatus } from "./ImportStatus";
import { LinkJobForm } from "./LinkJobForm";
import { PullRequestSettingsForm } from "./PullRequestSettingsForm";
import { SettingsForm } from "./SettingsForm";
import { WorkHoursForm } from "./WorkHoursForm";

// Each sync of an integration that is configured (user decisions 2026-10-06, 2026-10-26: Azure DevOps' PBI sync and mail
// import; one Pull requests card for Azure DevOps and GitHub, their enabled repos as chips), then the artefact cleanup,
// which needs neither. The cleanup card also holds the agents' log keep periods, one value
// for the whole PowerLoom (user decision 2026-11-28; they were a Log retention card of their own). The vault's work hours
// come first, as the hours its schedule plans in (user decision 2026-11-29; they were on Data).
export async function SyncTab({ db, current, ado, github, repos }: { db: PowerLoomDb; current: string; ado: AdoSettings | null; github: GitHubSettings | null; repos: RepoRow[] }) {
  const workHours = await readWorkHours(db, current);

  return (
    <>
      <WorkHoursForm key={`work-hours-${current}`} settings={workHours} timeZones={timeZoneChoices(new Date(), workHours.timeZone)} />
      {ado ? <AdoSyncs db={db} current={current} ado={ado} /> : <p className="quiet-line">PBI sync and mail sync need the Azure DevOps integration: set it up on the Integrations page.</p>}
      {ado || github ? <PullRequestsCard db={db} current={current} ado={ado} github={github} repos={repos} /> : <p className="quiet-line">Pull requests need Azure DevOps or GitHub: set one up on the Integrations page.</p>}
      <CleanupSettingsForm key={`cleanup-${current}`} settings={await readCleanupSettings(db, current)} usage={readCleanupUsage(current)} logDays={logRetentionDaysOf(await readOperationsView(db))} lastRun={await loadCleanupLastRun(current)} />
    </>
  );
}

async function PullRequestsCard({ db, current, ado, github, repos }: { db: PowerLoomDb; current: string; ado: AdoSettings | null; github: GitHubSettings | null; repos: RepoRow[] }) {
  const vault = (await readVault(db, current))!;
  const enabled = repos.filter((row) => !row.excluded);
  const adoNames = ado ? enabled.filter((row) => row.kind === "ado").map((row) => row.name) : [];
  const gitHubNames = github ? enabled.filter((row) => row.kind === "github").map((row) => `${row.adoProject}/${row.name}`) : [];
  const gitHubCheck = github ? { status: await readGitHubCheckStatus(db, current) } : null;

  return <PullRequestSettingsForm key={`prs-${current}`} enabled={vault.features.pullRequests} settings={await readPullRequestSettings(db, current)} repoNames={[...adoNames, ...gitHubNames]} gitHubCheck={gitHubCheck} />;
}

async function AdoSyncs({ db, current, ado }: { db: PowerLoomDb; current: string; ado: AdoSettings }) {
  const vault = (await readVault(db, current))!;
  const sync = await readSyncSettings(db, current);
  const mailboxes = (await loadMail(current))?.mailboxes ?? null;
  const importStatus = <ImportStatus mailboxes={mailboxes} />;

  return (
    <>
      <SettingsForm key={current} enabled={vault.features.adoSync} sync={sync} sprintOptions={await loadSprintChoices(ado)} currentSprint={await readCurrentSprint(db, current)} />
      <ImportSettingsForm key={`import-${current}`} enabled={vault.features.mailSync} settings={await readImportSettings(db, current)} status={importStatus} trusted={await loadTrusted()} />
      <LinkJobForm key={`link-job-${current}`} linkJob={await loadLinkJob(current)} mailboxes={mailboxes} />
    </>
  );
}
