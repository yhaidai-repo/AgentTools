import { MissingGitIdentityError, type RunShellRouteSlot, type RunWorktreeSlot } from "@powerloom/agents";
import { finishedHoldsOf, releaseFinishedHold } from "./finishedHolds";
import { removeGsdExtensions } from "./gsdExtensions";
import { codexGsdRolesSection } from "./codexGsdRolesSection";
import { gsdRuntimeOf } from "./gsdRuntimeConfig";
import { projectInstructionsSection } from "./projectInstructions";
import { RunImportRefusedError, gitShellConfig, lockControlFiles, unlockControlFiles, worktreeFolderName, type AgentExtensions, type AgentRequest, type AgentWorkspace, type OpenedRunRepo, type WorktreeGitDirs } from "@agenttools/runtime";
import { dirname, join } from "node:path";
import { identityEnv } from "./GsdWorktreePreparer";
import type { GitIdentity } from "./models/GitIdentity";
import type { GitIdentityEnv } from "./models/GitIdentityEnv";
import type { GsdPreparer } from "./models/GsdPreparer";
import type { GsdRuntime } from "./models/GsdRuntime";
import type { ResolvedWorkspace } from "./models/ResolvedWorkspace";
import type { WorkspaceLeasing } from "./models/WorkspaceLeasing";
import type { WorkspaceOptions } from "./models/WorkspaceOptions";
import type { WorkspaceRepos } from "./models/WorkspaceRepos";
import type { OpenedWorkspace } from "./models/OpenedWorkspace";
import type { PreparedWorktree } from "./models/PreparedWorktree";
import type { RunEnding } from "./models/RunEnding";
import type { RunShellHost } from "./models/RunShellHost";

// How long ending the processes of a run's shell may take before the run is taken as not quiet.
const QUIESCE_LIMIT_MS = 60_000;

// Turns a request's workspace into the folder, settings and environment the runtime runs it with, and tells the run's
// sandbox tools (`runWorktree`) which worktree is the run's until the run ends. The route the sandbox tools leave
// (`shellRoute`) sends the worktree shell's builds and tests to the run's sandbox. With `leasing`, a run waits for any
// other run on its repo and branch first, and holds the branch until the runner frees it when the run ends.
export class WorkspaceResolver {
  constructor(private readonly repos: WorkspaceRepos, private readonly gsd: GsdPreparer, private readonly options: WorkspaceOptions, private readonly runWorktree: RunWorktreeSlot, private readonly shellRoute: RunShellRouteSlot, private readonly leasing: WorkspaceLeasing | null = null) {}

  async resolve(request: AgentRequest): Promise<ResolvedWorkspace> {
    return this.withHosts(await this.resolveWorkspace(request, this.isSandboxed(request)));
  }

  // The run's shell commands run in its sandbox, which gets a git dir of its own: nothing in the shared clone is the sandbox's to write. So do the file
  // tools of a Codex run (it has no file tools of its own: Read, Edit and Write are the MCP server's, and they work in the sandbox too).
  private isSandboxed(request: AgentRequest): boolean {
    return this.needsSandbox(request) && this.options.sandboxAvailable?.() === true;
  }

  private needsSandbox(request: AgentRequest): boolean {
    const grants = request.capabilities;

    return grants?.shell === true || (isCodex(request) && (grants?.readCode === true || grants?.editCode === true));
  }

  // A run with the shell grant gets the host that runs all of its commands; a Codex run, whose file tools are the MCP server's, the host that does its file
  // calls. The shell's processes end before the run's files are read.
  private withHosts(resolved: ResolvedWorkspace): ResolvedWorkspace {
    const request = resolved.request;
    const shell = request.capabilities?.shell ? this.options.shellHost?.(request) ?? null : null;
    const files = isCodex(request) && request.cwd && this.needsSandbox(request) ? this.options.fileHost?.(request) ?? null : null;

    if (!shell && !files) {
      return resolved;
    }

    return { request: { ...request, ...(shell ? { shellHost: shell } : {}), ...(files ? { fileHost: files } : {}) }, release: async (_isQuiet?: boolean, hasFinished = false) => { await resolved.release(await quiesced(shell), hasFinished); } };
  }

  private async resolveWorkspace(request: AgentRequest, isSandboxed: boolean): Promise<ResolvedWorkspace> {
    const workspace = request.workspace;

    if (!workspace) {
      return { request, release: () => {} };
    }

    // Before anything is taken: a run with no identity to commit under starts nothing.
    const identity = await this.identityOf(workspace);
    const worktree = this.worktreePath(workspace);

    await this.leaseWorktree(request.runId, workspace, worktree);
    await this.repos.acquire([workspace.repo]);

    // A failed preparation gives the repo back at once (and removes the commands made for the run): the run never starts, so nothing else would.
    let prepared: PreparedWorktree | null = null;

    try {
      prepared = await this.openWorktree(workspace, worktree, identity, isSandboxed ? request.runId : null, gsdRuntimeOf(request.model.provider));

      this.runWorktree.current = { repo: workspace.repo.name, path: worktree, ...(prepared.run ? { runRepo: prepared.run.runRepo, objectsDir: prepared.run.objectsDir, startCommit: prepared.run.base } : {}) };
      this.runWorktree.last = this.runWorktree.current;

      if (!prepared.run) {
        await this.repos.recordForeignRefs(workspace.repo, request.runId, workspace.branch);
      }

      const instructions = workspace.gsd ? await this.gsdInstructions(request, workspace, worktree) : "";
      const opened: OpenedWorkspace = { run: prepared.run, extensions: prepared.extensions, startTip: await this.startTipOf(worktree, workspace, prepared.run) };

      return { request: inWorktree(request, worktree, { ...prepared.env, ...(prepared.run ? gitEnvOf(prepared.dirs, worktree) : {}) }, this.shellRoute, prepared.extensions, instructions, prepared.run !== null), release: (isQuiet = true, hasFinished = false) => this.finish(request.runId, workspace, opened, { isQuiet, hasFinished }) };
    } catch (error) {
      await removeGsdExtensions(prepared?.extensions ?? null);
      this.repos.release([workspace.repo]);
      throw error;
    }
  }

  private async gsdInstructions(request: AgentRequest, workspace: AgentWorkspace, worktree: string): Promise<string> {
    const project = await projectInstructionsSection(this.repos, workspace);
    const roles = startsSubagentsOnCodex(request) ? await codexGsdRolesSection(worktree) : "";

    return `${project}${roles}`;
  }

  // The tip the run starts from, which its squash folds from: a sandboxed run's git dir was made for it; a run on the shared clone reads it now.
  private async startTipOf(worktree: string, workspace: AgentWorkspace, run: OpenedRunRepo | null): Promise<string | null> {
    return run?.base ?? (await this.options.branchTip?.(worktree, workspace.branch)) ?? null;
  }

  private async leaseWorktree(runId: string, workspace: AgentWorkspace, path: string): Promise<void> {
    if (!this.leasing) {
      return;
    }

    const answer = await this.leasing.leases.acquire({ path, repo: workspace.repo.name, branch: workspace.branch }, runId, { signal: this.leasing.signal });

    if (!answer.ok) {
      throw new Error(answer.reason);
    }
  }

  // The run's agent has ended. A sandboxed run's branch is taken from its git dir into the shared clone (nothing else of it is); a run that shared the
  // clone has the refs it moved in other branches put back. Then the commits of a run that finished become its one hand-over commit (a run stopped
  // early keeps only its result, so its commits stay as checkpoints). A failure of any of it is logged, never the run's; then the repo is given back.
  private async finish(runId: string, workspace: AgentWorkspace, opened: OpenedWorkspace, ending: RunEnding): Promise<void> {
    await removeGsdExtensions(opened.extensions).catch((error) => console.error(`removing the commands given to run ${runId} failed:`, error));

    try {
      const isBranchTaken = await (opened.run ? this.handBackWhenQuiet(runId, workspace, opened.run, ending.isQuiet) : this.restoreForeignRefs(runId, workspace));

      if (isBranchTaken && ending.hasFinished) {
        await this.squashHandOver(runId, workspace, opened.startTip);
      }
    } catch (error) {
      console.error(`taking back ${workspace.repo.name} after run ${runId} failed:`, error);
    }

    this.release(workspace);
  }

  private async restoreForeignRefs(runId: string, workspace: AgentWorkspace): Promise<boolean> {
    await this.repos.restoreForeignRefs(workspace.repo, runId, (branch) => this.isHeldByOthers(runId, workspace, branch));

    return true;
  }

  // KI-023: a run hands over one commit `#<id> <summary>` (the message its writer set), not one per task, test step or review fix. Not while an earlier run
  // of the branch waits to be taken: its import needs the tip it started from, which the squash would replace.
  private async squashHandOver(runId: string, workspace: AgentWorkspace, startTip: string | null): Promise<void> {
    const message = this.runWorktree.handOverCommit;

    if (!message || !startTip || !this.options.squash) {
      return;
    }

    const waiting = await this.repos.pendingRunImport(workspace.repo, workspace.branch);

    if (waiting.length > 0) {
      console.warn(`the commits of run ${runId} on ${workspace.branch} were not folded into one: runs ${waiting.map((record) => record.runId).join(", ")} of the branch are not taken yet.`);

      return;
    }

    const outcome = await this.options.squash(this.worktreePath(workspace), { branch: workspace.branch, since: startTip, message });

    console.log(`the hand-over commit of run ${runId} on ${workspace.branch}: ${JSON.stringify(outcome)}`);
  }

  // A run whose processes could not be ended is not handed over: whatever still runs may be writing its git dir, and a bundle made now could be of a moving target.
  // Its git dir and record stay, and the next run of the branch or the next start takes the branch (the sandbox is still registered, so it is removed then).
  private async handBackWhenQuiet(runId: string, workspace: AgentWorkspace, run: OpenedRunRepo, isQuiet: boolean): Promise<boolean> {
    if (isQuiet) {
      await this.handBackBranch(runId, workspace, run);

      return true;
    }

    console.error(`the branch of run ${runId} (${workspace.branch}) was not taken: the processes of its sandbox could not be ended. Its git dir is kept; the next run of the branch or the next start takes it.`);

    return false;
  }

  // A bundle the runner refused is parked at once (the same bundle gets the same answer); any other failure (no sandbox, no service) is retried by the next run of
  // the branch and by the next start.
  private async handBackBranch(runId: string, workspace: AgentWorkspace, run: OpenedRunRepo): Promise<void> {
    try {
      const outcome = await this.options.handOver?.({ repo: workspace.repo, runId, branch: workspace.branch, base: run.base, worktree: this.worktreePath(workspace), runRepo: run.runRepo, objectsDir: run.objectsDir });

      if (outcome === null) {
        await this.repos.markRunRepoDone(workspace.repo, runId);
      }
    } catch (error) {
      if (error instanceof RunImportRefusedError) {
        await this.repos.parkRunImport(workspace.repo, runId, error.message);
      }

      throw error;
    }
  }

  // Another run's lease, or a person's hold on a branch's worktree.
  private async isHeldByOthers(runId: string, workspace: AgentWorkspace, branch: string): Promise<boolean> {
    const path = this.worktreePath({ ...workspace, branch });
    const leaseHolder = this.leasing?.leases.holder(path) ?? null;

    return (leaseHolder !== null && leaseHolder !== runId) || (await this.repos.heldReason(path)) !== null;
  }

  private release(workspace: AgentWorkspace): void {
    this.runWorktree.current = null;
    this.runWorktree.handOverCommit = undefined;
    this.repos.release([workspace.repo]);
  }

  private async identityOf(workspace: AgentWorkspace): Promise<GitIdentity> {
    const identity = await this.options.identities.of(workspace.repo);

    if (!identity) {
      throw new MissingGitIdentityError(workspace.repo.name);
    }

    return identity;
  }

  // The previous run left the worktree's control files read-only (lockControlFiles); the runner writes around them while it
  // opens and prepares the worktree, and locks them again before the agent's shell starts. The sandbox mounts the worktree
  // afterwards, so what the run left that must not be mounted is repaired first and the sandbox user's ownership is set last.
  private async openWorktree(workspace: AgentWorkspace, worktree: string, identity: GitIdentity, sandboxedRunId: string | null, runtime: GsdRuntime): Promise<PreparedWorktree> {
    await unlockControlFiles(worktree);
    await this.options.sandboxPrep.repair(worktree);
    await this.releaseFinishedHold(worktree);
    await this.repos.fetchBase(workspace.repo, workspace.baseBranch);
    await this.repos.openBranchWorktree(workspace.repo, workspace.baseBranch, workspace.branch, worktree);

    if (await this.followsRemote(workspace)) {
      await this.repos.followRemoteBranch(workspace.repo, workspace.branch, worktree);
    }

    await this.warnOtherBase(workspace, worktree);

    if (workspace.gsd || sandboxedRunId !== null) {
      await this.requireBaseControlFiles(workspace, worktree);
    }

    const env = workspace.gsd ? await this.prepareGsd(worktree, workspace, identity, runtime) : identityEnv(identity);
    const dirs = await this.gitDirsOf(worktree);

    await this.options.sandboxPrep.prepare(worktree);

    await this.settleEarlierRuns(workspace, sandboxedRunId);

    const run = sandboxedRunId === null ? null : await this.repos.openRunRepo(workspace.repo, sandboxedRunId, workspace.branch, worktree, dirs.adminDir);

    // Right before the lock: nothing the agent writes can have changed the install by now.
    const extensions = workspace.gsd ? await this.gsd.extensionsOf(worktree, runtime) : null;

    try {
      await lockControlFiles(worktree);
    } catch (error) {
      await removeGsdExtensions(extensions);
      throw error;
    }

    return { env, dirs, run, extensions };
  }

  // An earlier run of this branch whose commits were never taken would be left behind the tip this run starts from: it is settled first, and a failure of that
  // is logged and does not stop the run (what stays is kept in its git dir for a person, as a crash leaves it).
  private async settleEarlierRuns(workspace: AgentWorkspace, runId: string | null): Promise<void> {
    if (runId === null || !this.options.settleEarlierRuns) {
      return;
    }

    try {
      (await this.options.settleEarlierRuns(workspace.repo, workspace.branch, runId)).forEach((line) => console.log(line));
    } catch (error) {
      console.error(`settling the earlier runs of ${workspace.branch} failed:`, error);
    }
  }

  // A worktree is held for a person's hand-over task (F-137); once that task is closed nothing needs the hold, and it would block the branch here for good.
  private async releaseFinishedHold(worktree: string): Promise<void> {
    try {
      await this.tryReleaseFinishedHold(worktree);
    } catch (error) {
      console.error(`the hold on ${worktree} was kept (checking it failed):`, error);
    }
  }

  private async tryReleaseFinishedHold(worktree: string): Promise<void> {
    const reason = await this.repos.heldReason(worktree);

    if (reason === null || !this.options.openHandOvers) {
      return;
    }

    const [finished] = await finishedHoldsOf([{ path: worktree, reason }], this.options.openHandOvers);

    if (finished) {
      await releaseFinishedHold(this.repos, finished);
    }
  }

  private async followsRemote(workspace: AgentWorkspace): Promise<boolean> {
    if (workspace.followsRemote) {
      return true;
    }

    return workspace.followsPushedBranch === true && (await this.repos.hasRemoteBranch(workspace.repo, workspace.branch));
  }

  // The CLI loads the project's `.claude` (settings, hooks, skills) and `.codex` from the worktree and runs them with its own rights: a branch that carries
  // changes to them (or a submodule) that its base does not have is not opened. The import of a run's branch refuses them too; this covers a branch that got
  // them any other way.
  // A worktree kept from an earlier run may have been cut from another base (before a hot-fix's base was said, KI-024): the runner never moves its commits,
  // so it says so for a person to set the branch again.
  private async warnOtherBase(workspace: AgentWorkspace, worktree: string): Promise<void> {
    if (await this.repos.isBasedOn(worktree, workspace.baseBranch)) {
      return;
    }

    console.warn(`Branch ${workspace.branch} doesn't contain origin/${workspace.baseBranch}: it was cut from another base. Its commits are kept; to start it from ${workspace.baseBranch}, set the work branch again (pbi_saveBranch).`);
  }

  private async requireBaseControlFiles(workspace: AgentWorkspace, worktree: string): Promise<void> {
    const changed = await this.repos.controlFilesChangedSince(worktree, workspace.baseBranch);

    if (changed.length > 0) {
      throw new Error(`Branch ${workspace.branch} carries changes to agent control files or submodules that ${workspace.baseBranch} does not have (${changed.slice(0, 5).join(", ")}): a run would execute them. Take them out of the branch and run again.`);
    }
  }

  // From the cache, not from the worktree's own `.git`, which a run can rewrite.
  private async gitDirsOf(worktree: string): Promise<WorktreeGitDirs> {
    const dirs = await this.repos.worktreeGitDirs(worktree);

    if (!dirs) {
      throw new Error(`${worktree} is not a worktree of the repo cache: its sandbox cannot mount it.`);
    }

    return dirs;
  }

  private prepareGsd(worktree: string, workspace: AgentWorkspace, identity: GitIdentity, runtime: GsdRuntime): Promise<GitIdentityEnv> {
    if (!this.options.gsdCore) {
      throw new Error("The run asks for a GSD workspace, but the runner has no GSD (GSD_CORE_DIR is not set).");
    }

    return this.gsd.prepare({ worktree, gsdCore: this.options.gsdCore, identity, seed: workspace.gsdSeed, runtime });
  }

  // One worktree per repo and branch, so a PBI's planning run and implementation run share it.
  private worktreePath(workspace: AgentWorkspace): string {
    return join(this.options.worktreeRoot, workspace.repo.name, worktreeFolderName(workspace.branch));
  }
}

function isCodex(request: AgentRequest): boolean {
  return gsdRuntimeOf(request.model.provider) === "codex";
}

function startsSubagentsOnCodex(request: AgentRequest): boolean {
  return isCodex(request) && request.capabilities?.subAgents === true;
}

// A host that cannot end its processes (or does not answer within QUIESCE_LIMIT_MS) does not stop the run from ending, but the run's branch is not taken then.
async function quiesced(host: RunShellHost | null): Promise<boolean> {
  if (!host?.quiesce) {
    return true;
  }

  try {
    await Promise.race([host.quiesce(), new Promise<never>((_resolve, reject) => setTimeout(() => reject(new Error(`no answer within ${QUIESCE_LIMIT_MS / 1000} s`)), QUIESCE_LIMIT_MS).unref())]);

    return true;
  } catch (error) {
    console.error("ending the processes of the run's shell failed:", error);

    return false;
  }
}

// Every git command of the CLI and its hooks runs on the runner's own view of the worktree (its entry in the shared clone), never on the run's git dir,
// which the sandbox writes and which the worktree's `.git` file names, with the shell's own git settings (no hooks or fsmonitor, no descent into a submodule).
function gitEnvOf(dirs: WorktreeGitDirs, worktree: string): Record<string, string> {
  return { GIT_DIR: dirs.adminDir, GIT_COMMON_DIR: dirs.commonDir, GIT_WORK_TREE: worktree, GIT_CEILING_DIRECTORIES: dirname(worktree), ...gitShellConfig() };
}

// A GSD run, and any run whose shell is in a sandbox, loads no setting source of the worktree: the CLI finds a nested skill or agent when a file is read, in a
// folder the sandbox can write (GSD's commands, agents and hooks come as extensions, from places the agent cannot write).
function inWorktree(request: AgentRequest, worktree: string, env: GitIdentityEnv, shellRoute: RunShellRouteSlot, extensions: AgentExtensions | null, instructions: string, isSandboxed: boolean): AgentRequest {
  const settingSources = request.workspace?.gsd || isSandboxed ? [] : request.settingSources;
  const route = shellRoute.current ? { shellRoute: shellRoute.current } : {};
  const given = extensions ? { extensions } : {};
  // GSD's tools pick their install by runtime (its Codex install is `.codex/gsd-core`); the run's shell passes GSD_* on.
  const runtime: Record<string, string> = request.workspace?.gsd && isCodex(request) ? { GSD_RUNTIME: "codex" } : {};

  return { ...request, systemPrompt: `${request.systemPrompt}${instructions}`, cwd: worktree, settingSources, env: { ...request.env, ...env, ...runtime }, ...route, ...given };
}
