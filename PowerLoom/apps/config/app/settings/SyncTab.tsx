import { loadSprintChoices } from "@powerloom/ado";
import { readCleanupSettings, readCurrentSprint, readGitHubCheckStatus, readImportSettings, readOperationsView, readPullRequestSettings, readSyncSettings, readVault, readWorkHoursView, type AdoSettings, type GitHubSettings, type RepoRow } from "@powerloom/core";
import type { PowerLoomDb } from "@powerloom/db";
import { timeZoneChoices } from "@powerloom/ui";
import { loadCleanupLastRun } from "@/lib/cleanupLastRun";
import { readCleanupUsage } from "@/lib/cleanupUsage";
import { logRetentionDaysOf } from "@/lib/logRetention";
import { syncCardsOf } from "@/lib/syncCards";
import { loadLinkJob, loadMail, loadTrusted } from "@/lib/mailSettings";
import { CleanupSettingsForm } from "./CleanupSettingsForm";
import { ImportSettingsForm } from "./ImportSettingsForm";
import { ImportStatus } from "./ImportStatus";
import { LinkJobForm } from "./LinkJobForm";
import { PullRequestSettingsForm } from "./PullRequestSettingsForm";
import { SettingsForm } from "./SettingsForm";
import { WorkHoursForm } from "./WorkHoursForm";

// Each sync of an integration that is configured (user decisions 2026-10-06, 2026-10-26: Azure DevOps' PBI sync and mail
// import (the mail sync itself shows in every vault); one Pull requests card for Azure DevOps and GitHub, their enabled repos as chips), and nothing of one the vault
// has not connected; then the artefact cleanup, which needs neither. The cleanup card also holds the agents' log keep periods, one value
// for the whole PowerLoom (user decision 2026-11-28; they were a Log retention card of their own). The vault's work hours
// come first, as the hours its schedule plans in (user decision 2026-11-29; they were on Data).
export async function SyncTab({ db, current, ado, github, repos }: { db: PowerLoomDb; current: string; ado: AdoSettings | null; github: GitHubSettings | null; repos: RepoRow[] }) {
  const workHours = await readWorkHoursView(db, current);
  const cards = syncCardsOf({ ado: ado !== null, github: github !== null });

  return (
    <>
      <WorkHoursForm key={`work-hours-${current}`} view={workHours} timeZones={timeZoneChoices(new Date(), workHours.hours.timeZone)} />
      {cards.includes("pbiSync") && ado && <PbiSyncCard db={db} current={current} ado={ado} />}
      {cards.includes("mailSync") && <MailSyncCard db={db} current={current} hasAdo={ado !== null} />}
      {cards.includes("linkJob") && <LinkJobCard current={current} />}
      {cards.includes("pullRequests") && <PullRequestsCard db={db} current={current} ado={ado} github={github} repos={repos} />}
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

  return <PullRequestSettingsForm key={`prs-${current}`} enabled={vault.features.pullRequests} settings={await readPullRequestSettings(db, current)} repoNames={[...adoNames, ...gitHubNames]} gitHubCheck={gitHubCheck} sources={[...(ado ? ["Azure DevOps"] : []), ...(github ? ["GitHub"] : [])]} />;
}

async function PbiSyncCard({ db, current, ado }: { db: PowerLoomDb; current: string; ado: AdoSettings }) {
  const vault = (await readVault(db, current))!;

  return <SettingsForm key={current} enabled={vault.features.adoSync} sync={await readSyncSettings(db, current)} sprintOptions={await loadSprintChoices(ado)} currentSprint={await readCurrentSprint(db, current)} />;
}

// Mail is read in every vault: New mail flows and the trusted addresses need no integration.
async function MailSyncCard({ db, current, hasAdo }: { db: PowerLoomDb; current: string; hasAdo: boolean }) {
  const vault = (await readVault(db, current))!;
  const mailboxes = (await loadMail(current))?.mailboxes ?? null;

  return <ImportSettingsForm key={`import-${current}`} enabled={vault.features.mailSync} settings={await readImportSettings(db, current)} status={<ImportStatus mailboxes={mailboxes} />} trusted={await loadTrusted()} hasAdo={hasAdo} />;
}

async function LinkJobCard({ current }: { current: string }) {
  const mailboxes = (await loadMail(current))?.mailboxes ?? null;

  return <LinkJobForm key={`link-job-${current}`} linkJob={await loadLinkJob(current)} mailboxes={mailboxes} />;
}
