// First import: @powerloom/agents patches dns.lookup, and imports run in order, so no client is created before it.
import { AGENT_DEFAULTS, AgentDepsFactory, CodexDeviceLogin, CodexHome, DevHubLeases, GLOBAL_DEFAULTS, clearReviewCheckouts, closeOrphanedBrowser, closeRunBrowser, createAzureUserLogin, depsEnvFromProcess, devHubsOfVaults, liveRunsOf, recoverInterruptedRuns, removeOrphanedSandboxes, removeRunSandbox, requireEnv, runAgentTask, spawnCodexLogin, stackOwner, stopOrphanedStack, stopRunStack, WorktreeLeases, RunSandboxHandle, createSandboxFiles, createSandboxShell, handOverRunBranch, type AgentDeps, type LiveRuns, type RunShellRouteSlot, type RunWorktreeSlot } from "@powerloom/agents";
import { captureConsoleErrors, saveClaudeEnvTokenReport, type AgentRunJob } from "@powerloom/core";
import { OUTSIDE_KINDS, createDb, dataAccess, localItem, runFailureReport } from "@powerloom/db";
import { BrowserClient } from "@powerloom/browser";
import { DevHubClient, checkDevHub } from "@powerloom/devhub";
import { SandboxClient } from "@powerloom/sandbox";
import { SqlReader } from "@powerloom/sql";
import { ClaudeAgentSdkRuntime, CodexSdkRuntime, RuntimeRegistry, prepareCliAccount } from "@agenttools/runtime";
import { and, eq, lt, notInArray } from "drizzle-orm";
import { sweepGsdExtensions } from "./gsdExtensions";
import { PowerLoomCallback, type CompletedRun } from "./powerloomCallback";
import { RunnerServer } from "./runnerServer";
import { runAcceptedJob } from "./runAcceptedJob";
import { basename, join } from "node:path";
import { RunnerMaintenance } from "./RunnerMaintenance";
import { GitIdentitySource } from "./GitIdentitySource";
import { LiveOperations } from "./LiveOperations";
import { GsdWorktreePreparer } from "./GsdWorktreePreparer";
import { SandboxWorktreePrep } from "./SandboxWorktreePrep";
import { WorkspaceResolver } from "./WorkspaceResolver";
import { workspaceRuntimes } from "./workspaceRuntimes";

const TRACE_RETENTION_DAYS = 30;
const INTERRUPTED: CompletedRun = { runId: null, outcome: "aborted", error: "the agent-runner stopped during the run" };
// Coding agents' worktrees (one per repo and branch) are kept beside the repo caches, where the repo tools don't list them.
const WORKTREES = ".worktrees";
// The user's global git config, mounted read-only by compose (GITCONFIG_PATH); only its user.name and user.email are read.
const identities = new GitIdentitySource(process.env.GIT_IDENTITY_CONFIG || null);

const { db, pool } = createDb(requireEnv("DATABASE_URL"));

// Warnings and errors also go to the error log, which chats read (logs_read) without Grafana.
captureConsoleErrors(db, "runner");
// PowerLoom's dispatcher decides what runs and when (it owns the schedules); this many tasks may run here at once
// (Settings → Agents → Parallel runs, read at each start; RUNNER_MAX_PARALLEL_RUNS is the default, 1: one task at a time).
// The log retention days are read at each cleanup.
const runnerPort = Number(process.env.RUNNER_PORT ?? "3200");
const operations = new LiveOperations(db);
// The Azure MCP server's `az` shim asks this runner for tokens.
const env = depsEnvFromProcess(`http://127.0.0.1:${runnerPort}`);
// Claude's transcripts are kept only where CLAUDE_CONFIG_DIR is set to a volume (compose), so a task's next run can
// continue a run that didn't finish, even after a restart (user decision 2026-10-19).
const keepConversations = Boolean(process.env.CLAUDE_CONFIG_DIR);

// The Claude CLI runs as the sandbox's user and Codex as root: each gets its own state folder, and nobody else's.
await prepareCliAccount({ claudeConfigDir: process.env.CLAUDE_CONFIG_DIR, codexHome: process.env.CODEX_HOME });
const runtimes = new RuntimeRegistry().register(new ClaudeAgentSdkRuntime(keepConversations));
// Codex signs in to PowerLoom's own home (PowerLoom/agent-homes/codex, mounted at CODEX_HOME; never the user's ~/.codex).
// It is always registered when the home is there: the connected check before a run decides whether it may run.
const codexHome = process.env.CODEX_HOME ? new CodexHome(process.env.CODEX_HOME) : null;

if (codexHome) {
  runtimes.register(new CodexSdkRuntime({ keepConversations: true, codexHome: codexHome.path }));
}

const codex = codexHome ? { home: codexHome, login: new CodexDeviceLogin(codexHome, { spawn: spawnCodexLogin }) } : null;
const azureLogin = createAzureUserLogin(db);
const deps = await AgentDepsFactory.create(db, pool, env, { azureLogin, runtimes });
// One run per DevHub at a time: a second run that needs a vault's DevHub waits for the first (its stack).
const devHubLeases = new DevHubLeases();
// One run per repo and branch at a time: two runs on one branch would share its worktree, so the second waits.
const worktreeLeases = new WorktreeLeases();
// The host's sandbox service, for the runs' sandbox cleanup; null where SANDBOX_URL / SANDBOX_TOKEN aren't set.
const sandbox = env.sandbox ? new SandboxClient(env.sandbox.url, env.sandbox.token) : null;
// PowerLoom's browser service, for the runs' browser cases; null where BROWSER_URL / BROWSER_TOKEN aren't set.
const browser = env.browser ? new BrowserClient(env.browser.url, env.browser.token) : null;

// PowerLoom dispatches the tasks and takes the one callback per run (the vault's adoa-backend-delivery note, phase 5).
const powerloom = new PowerLoomCallback(env.powerloomUrl);

await deps.ensureStores(AGENT_DEFAULTS, GLOBAL_DEFAULTS);
// Settings → AI providers shows Claude as connected through .env while no token is saved there; the token stays here.
await saveClaudeEnvTokenReport(db, Boolean(process.env.CLAUDE_CODE_OAUTH_TOKEN));

const sqlReader = new SqlReader();
const server = new RunnerServer(runAndReport, (connectionString) => sqlReader.check(connectionString), (url, token) => checkDevHub(new DevHubClient(url, token)), azureLogin, env.azureTokenSecret, codex,
  new RunnerMaintenance(join(process.env.CLAUDE_CONFIG_DIR ?? "/agent-sessions", ".deployment-maintenance.json")), () => operations.maxParallelRuns());

// The sweeps touch only what no run of this process owns: at this cold start that is everything left behind.
const live = await liveRunsOf(db, server.runningTaskIds());

for (const taskId of await recoverInterruptedRuns(db, live.taskIds)) {
  await report(taskId, INTERRUPTED);
}

await stopOrphanedStacks(live);
await removeOrphanedRunSandboxes(live);
await removeLeftoverGsdPlugins();
await putBackLeftoverRefs(live);
await importLeftoverRuns(live);
await clearReviewCheckouts(env.repoCacheRoot, live.runIds);

server.listen(runnerPort);
console.log(`agent-runner started; providers: ${runtimes.providers().join(", ")}; up to ${await operations.maxParallelRuns()} parallel run(s)`);

process.once("SIGTERM", stop);
process.once("SIGINT", stop);

// Every run ends with the callback, also a failed one and a task the runner refused: PowerLoom waits for it.
async function runAndReport(job: AgentRunJob, stop: AbortSignal): Promise<void> {
  let devHub: AgentDeps["devHub"] = null;
  let azure: AgentDeps["azure"] = null;
  let repoCache: AgentDeps["repoCache"] | null = null;

  await runAcceptedJob(job, {
    maintain: purgeOldTraces,
    execute: async () => {
      const runDeps = await deps.forVault(await vaultOfJob(job));
      devHub = runDeps.devHub;
      azure = runDeps.azure;
      const runWorktree: RunWorktreeSlot = { current: null };
      const runShellRoute: RunShellRouteSlot = { current: null };
      const runSandbox = new RunSandboxHandle(runDeps.sandbox, runWorktree);
      repoCache = runDeps.repoCache;
      const runtimes = workspaceRuntimes(runDeps.runtimes, workspaceResolver(runDeps, runWorktree, runShellRoute, stop, runSandbox));
      const result = await runAgentTask({ ...runDeps, runtimes, runWorktree, runShellRoute, runSandbox, runBuildLog: { runs: [], restores: [] }, stop, devHubLeases }, job);
      return result ? { runId: result.runId, outcome: result.outcome, error: result.error ?? null } : null;
    },
    cleanups: [
      async (completed) => { if (browser && completed.runId !== null) logStackNote(await closeRunBrowser(browser, completed.runId)); },
      async (completed) => { if (devHub && completed.runId !== null) logStackNote(await stopRunStack(devHub.client, completed.runId)); },
      async (completed) => { if (sandbox && completed.runId !== null) logStackNote(await removeRunSandbox(sandbox, completed.runId)); },
      async (completed) => {
        if (repoCache && completed.runId !== null) {
          await removeTakenRunRepos(repoCache, completed.runId);
        }
      },
      async (completed) => { if (completed.runId !== null) devHubLeases.release(stackOwner(completed.runId)); },
      async (completed) => { if (completed.runId !== null) worktreeLeases.release(String(completed.runId)); },
      async () => { await deps.closeAzure(azure); },
    ],
    report: (completed) => report(job.taskId, completed),
  });
}

// A run with a workspace runs in its branch's worktree of the vault's repo cache; GSD comes from GSD_CORE_DIR. Its commits carry
// the user's git identity (the source repo's, else the global git config mounted at GIT_IDENTITY_CONFIG), never one of the agents'.
function workspaceResolver(runDeps: AgentDeps, runWorktree: RunWorktreeSlot, runShellRoute: RunShellRouteSlot, stop: AbortSignal, runSandbox: RunSandboxHandle): WorkspaceResolver {
  const worktreeRoot = join(runDeps.repoCacheRoot, WORKTREES, basename(runDeps.repoCache.root));

  return new WorkspaceResolver(runDeps.repoCache, new GsdWorktreePreparer(), { worktreeRoot, gsdCore: process.env.GSD_CORE_DIR ?? null, identities, sandboxPrep: new SandboxWorktreePrep(), shellHost: (request) => (runSandbox.isAvailable ? createSandboxShell(runSandbox, request) : null), fileHost: (request) => (runSandbox.isAvailable ? createSandboxFiles(runSandbox, request) : null), sandboxAvailable: () => runSandbox.isAvailable, handOver: (run) => handOverRunBranch(runDeps.repoCache, runSandbox, run) }, runWorktree, runShellRoute, { leases: worktreeLeases, signal: stop });
}

// At start: a browser case a run left behind (the runner stopped mid-run) is closed, and its stack is stopped on every
// DevHub a vault points at, unless its run is live here.
async function stopOrphanedStacks(live: LiveRuns): Promise<void> {
  if (browser) {
    logStackNote(await closeOrphanedBrowser(browser, live.owners));
  }

  for (const client of await devHubsOfVaults(db)) {
    logStackNote(await stopOrphanedStack(client, live.owners));
  }
}

// At start: a sandbox a run left behind is removed, unless its run is live here.
async function removeOrphanedRunSandboxes(live: LiveRuns): Promise<void> {
  if (sandbox) {
    logStackNote(await removeOrphanedSandboxes(sandbox, live.owners));
  }
}

// At start: the refs a run's git moved in other branches and that a crash kept from being put back (ForeignRefGuard) are put back,
// in every vault's repo cache (the ones the runs use), except for runs that are live here.
// At start: the commands made for a GSD run that was cut off are in a temp folder of their own; they are removed once they are old enough to be nobody's.
async function removeLeftoverGsdPlugins(): Promise<void> {
  const removed = await sweepGsdExtensions();

  if (removed > 0) {
    console.log(`removed ${removed} leftover GSD plugin folder(s)`);
  }
}

async function putBackLeftoverRefs(live: LiveRuns): Promise<void> {
  const restored = await deps.putBackLeftoverRefs(new Set([...live.runIds].map(String)));

  restored.forEach((ref) => console.log(`put back ${ref} after a run was cut off`));
}

// At start: a run whose sandbox had a git dir of its own and that a crash cut off has its branch taken by a throwaway sandbox (see AgentDepsFactory).
async function importLeftoverRuns(live: LiveRuns): Promise<void> {
  const done = await deps.importLeftoverRuns(new Set([...live.runIds].map(String)));

  done.forEach((note) => console.log(note));
}

// After a run: its git dir goes once its branch is in the shared clone (it stays, with its record, when taking the branch failed: the next start retries).
async function removeTakenRunRepos(cache: AgentDeps["repoCache"], runId: number): Promise<void> {
  const taken = (await cache.runRepoRecords()).filter((record) => record.runId === String(runId) && record.isImported === true);

  for (const record of taken) {
    await cache.removeRunRepo({ name: record.repo, remoteUrl: "", defaultBranch: "" }, record.runId);
  }
}

function logStackNote(note: string | null): void {
  if (note) {
    console.log(note);
  }
}

// A callback PowerLoom can't take is logged, not thrown: the run itself is already recorded.
async function report(taskId: string, completed: CompletedRun): Promise<void> {
  try {
    await powerloom.completed(taskId, completed);
  } catch (error) {
    console.error(`${taskId}: reporting the completed run to PowerLoom failed:`, error);
  }
}

// The run's vault: the task's PBI's, or the task's own (a tech-writer or vault-review task without a PBI).
async function vaultOfJob(job: AgentRunJob): Promise<string> {
  const [task] = await db.select({ vault: localItem.vault }).from(localItem).where(eq(localItem.id, job.taskId));

  if (!task) {
    throw new Error(`task ${job.taskId} isn't in PowerLoom`);
  }

  return task.vault;
}

// The data access log outlives the traces (user decision 2026-10-13: every outside read traceable); counts only, no data.
// Every other tool call (repos, docs, web, PowerLoom's own tools) is the bulk of the log and matters for less long.
async function purgeOldTraces(): Promise<void> {
  const { dataAccessRetentionDays, toolCallRetentionDays } = await operations.current();

  await deps.usageStore.purgeTraceBefore(daysAgo(TRACE_RETENTION_DAYS));
  await db.delete(dataAccess).where(lt(dataAccess.startedAt, daysAgo(dataAccessRetentionDays)));
  await db.delete(runFailureReport).where(lt(runFailureReport.createdAt, daysAgo(dataAccessRetentionDays)));
  await db.delete(dataAccess).where(and(notInArray(dataAccess.kind, OUTSIDE_KINDS), lt(dataAccess.startedAt, daysAgo(toolCallRetentionDays))));
}

function daysAgo(days: number): Date {
  return new Date(Date.now() - days * 24 * 60 * 60 * 1000);
}

async function stop(): Promise<void> {
  await server.close();
  await pool.end();
  process.exit(0);
}
