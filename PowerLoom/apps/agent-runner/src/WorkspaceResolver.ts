import { MissingGitIdentityError, type RunShellRouteSlot, type RunWorktreeSlot } from "@powerloom/agents";
import { lockControlFiles, unlockControlFiles, type AgentRequest, type AgentWorkspace } from "@agenttools/runtime";
import { join } from "node:path";
import { identityEnv } from "./GsdWorktreePreparer";
import type { GitIdentity } from "./models/GitIdentity";
import type { GitIdentityEnv } from "./models/GitIdentityEnv";
import type { GsdPreparer } from "./models/GsdPreparer";
import type { ResolvedWorkspace } from "./models/ResolvedWorkspace";
import type { WorkspaceLeasing } from "./models/WorkspaceLeasing";
import type { WorkspaceOptions } from "./models/WorkspaceOptions";
import type { WorkspaceRepos } from "./models/WorkspaceRepos";

// GSD's installer writes its hooks and permissions to settings.local.json, which the "project" source alone never reads.
const GSD_SETTING_SOURCES: AgentRequest["settingSources"] = ["project", "local"];

// Turns a request's workspace into the folder, settings and environment the runtime runs it with, and tells the run's
// sandbox tools (`runWorktree`) which worktree is the run's until the run ends. The route the sandbox tools leave
// (`shellRoute`) sends the worktree shell's builds and tests to the run's sandbox. With `leasing`, a run waits for any
// other run on its repo and branch first, and holds the branch until the runner frees it when the run ends.
export class WorkspaceResolver {
  constructor(private readonly repos: WorkspaceRepos, private readonly gsd: GsdPreparer, private readonly options: WorkspaceOptions, private readonly runWorktree: RunWorktreeSlot, private readonly shellRoute: RunShellRouteSlot, private readonly leasing: WorkspaceLeasing | null = null) {}

  async resolve(request: AgentRequest): Promise<ResolvedWorkspace> {
    const workspace = request.workspace;

    if (!workspace) {
      return { request, release: () => {} };
    }

    // Before anything is taken: a run with no identity to commit under starts nothing.
    const identity = await this.identityOf(workspace);
    const worktree = this.worktreePath(workspace);

    await this.leaseWorktree(request.runId, workspace, worktree);
    await this.repos.acquire([workspace.repo]);

    // A failed preparation gives the repo back at once: the run never starts, so nothing else would.
    try {
      const env = await this.openWorktree(workspace, worktree, identity);

      this.runWorktree.current = { repo: workspace.repo.name, path: worktree };

      return { request: inWorktree(request, worktree, env, this.shellRoute), release: () => this.release(workspace) };
    } catch (error) {
      this.repos.release([workspace.repo]);
      throw error;
    }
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

  private release(workspace: AgentWorkspace): void {
    this.runWorktree.current = null;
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
  // opens and prepares the worktree, and locks them again before the agent's shell starts.
  private async openWorktree(workspace: AgentWorkspace, worktree: string, identity: GitIdentity): Promise<GitIdentityEnv> {
    await unlockControlFiles(worktree);
    await this.repos.openBranchWorktree(workspace.repo, workspace.baseBranch, workspace.branch, worktree);

    const env = workspace.gsd ? await this.prepareGsd(worktree, workspace, identity) : identityEnv(identity);

    await lockControlFiles(worktree);

    return env;
  }

  private prepareGsd(worktree: string, workspace: AgentWorkspace, identity: GitIdentity): Promise<GitIdentityEnv> {
    if (!this.options.gsdCore) {
      throw new Error("The run asks for a GSD workspace, but the runner has no GSD (GSD_CORE_DIR is not set).");
    }

    return this.gsd.prepare({ worktree, gsdCore: this.options.gsdCore, identity, seed: workspace.gsdSeed });
  }

  // One worktree per repo and branch, so a PBI's planning run and implementation run share it.
  private worktreePath(workspace: AgentWorkspace): string {
    return join(this.options.worktreeRoot, workspace.repo.name, workspace.branch.replace(/[^\w.-]+/g, "-"));
  }
}

function inWorktree(request: AgentRequest, worktree: string, env: GitIdentityEnv, shellRoute: RunShellRouteSlot): AgentRequest {
  const settingSources = request.workspace?.gsd ? GSD_SETTING_SOURCES : request.settingSources;
  const route = shellRoute.current ? { shellRoute: shellRoute.current } : {};

  return { ...request, cwd: worktree, settingSources, env: { ...request.env, ...env }, ...route };
}
