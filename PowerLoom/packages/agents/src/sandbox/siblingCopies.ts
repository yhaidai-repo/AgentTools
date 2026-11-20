import type { AgentDeps } from "../models/AgentDeps";
import type { OutsideToolResult } from "../models/OutsideToolResult";
import type { RepoAccess } from "../models/RepoAccess";
import { agentRepos, repoFolderName } from "../repos/agentRepos";
import type { RunSandbox } from "./models/RunSandbox";
import type { RunWorktree } from "./models/RunWorktree";
import type { SandboxAccess } from "./models/SandboxAccess";
import { snapshotOf } from "./repoSnapshot";
import { recordSubmoduleNotes } from "./submoduleNotes";
import { siblingNamesOf } from "./repoSetupLookup";
import { failure } from "./sandboxResults";

// A repo whose solutions reference sibling repos (`..\PVS.Shared\x.csproj`, KI-020) builds from a copy: the sibling repos are copied in beside it at
// /workspace/<name>. A mounted worktree sits at the runner's own path, where nothing is next to it, so its repo gets a copy of its own as well.
// The siblings come from the vault's catalogue like open_repo's: held in the repo cache until the run's repos are closed, at the default branch's checkout.
export async function copyWithSiblings(deps: AgentDeps, access: SandboxAccess, repos: RepoAccess, sandbox: RunSandbox, worktree: RunWorktree | null, names: string[]): Promise<OutsideToolResult | null> {
  for (const name of names.filter((repo) => siblingNamesOf(access, repo).length > 0)) {
    const held = await holdSiblings(deps, access, repos, name);

    if (held) {
      return held;
    }

    const copied = await copyAll(deps, access, sandbox, worktree, [name, ...siblingNamesOf(access, name).map(repoFolderName)].filter((folder) => !sandbox.copied.includes(folder)), name);

    if (copied) {
      return copied;
    }
  }

  return null;
}

async function holdSiblings(deps: AgentDeps, access: SandboxAccess, repos: RepoAccess, repo: string): Promise<OutsideToolResult | null> {
  const wanted = siblingNamesOf(access, repo);
  const found = await agentRepos(deps.db, [{ vault: access.packageCache, names: wanted }]);
  const missing = wanted.filter((name) => !found.some((ref) => ref.catalogName?.toLowerCase() === name.toLowerCase()));

  if (missing.length > 0) {
    return { text: `${repo}'s sibling repos ${missing.join(", ")} are not enabled repos of the vault's catalogue (repo_saveCommands sets the siblings, Settings → Repositories the catalogue).`, isError: true };
  }

  const fresh = found.filter((ref) => !repos.repos.some((held) => held.name === ref.name));
  const commits = fresh.length > 0 ? await deps.repoCache.acquire(fresh) : {};

  repos.repos.push(...fresh);
  Object.assign(repos.commits, commits);

  return null;
}

async function copyAll(deps: AgentDeps, access: SandboxAccess, sandbox: RunSandbox, worktree: RunWorktree | null, folders: string[], repo: string): Promise<OutsideToolResult | null> {
  for (const folder of folders) {
    const isRepo = folder === repo;
    const snapshot = await snapshotOf(deps.repoCache.root, isRepo ? worktree : null, folder, deps.runPinnedSource ?? null);
    const answer = await access.client.uploadRepo(sandbox.info!.id, folder, snapshot.tar, isRepo ? "your worktree" : `sibling of ${repo}`);

    if (!answer.ok) {
      return failure(answer);
    }

    recordSubmoduleNotes(sandbox, folder, snapshot.submodules);

    sandbox.copied.push(folder);

    if (!sandbox.repos.includes(folder)) {
      sandbox.repos.push(folder);
    }
  }

  return null;
}
