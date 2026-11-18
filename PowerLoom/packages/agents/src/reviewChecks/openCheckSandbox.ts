import type { RestoreResult, SandboxAnswer } from "@powerloom/sandbox";
import type { AgentDeps } from "../models/AgentDeps";
import { agentRepos, type CatalogRepoRef } from "../repos/agentRepos";
import type { RunSandboxHandle } from "../sandbox/RunSandboxHandle";
import type { SandboxAccess } from "../sandbox/models/SandboxAccess";
import { restoreTargetsOf, siblingFolders, siblingNamesOf } from "../sandbox/repoSetupLookup";
import { snapshotOf, workspaceSnapshot } from "../sandbox/repoSnapshot";
import { firstProblem } from "./firstProblem";
import { SandboxCheckHost } from "./SandboxCheckHost";
import type { CheckSandboxPlan } from "./models/CheckSandboxPlan";
import type { CheckTree } from "./models/CheckTree";

const BASE_SUFFIX = "-base";
const RESTORE_STEP_CHARS = 600;

/** The folder of the merge-base tree in the sandbox: beside the head's, never inside it. */
export function baseFolderOf(folder: string): string {
  return `${folder}${BASE_SUFFIX}`;
}

/**
 * Fills the review's sandbox and returns the checks' host, or why it can't be done. The head tree and the sibling repos are copied in; the packages are restored from the
 * BASE tree's files, never the PR's: a restore runs a repo's build files with the network and the feeds' sign-ins, so what the PR changed must not reach it. Both trees then
 * build offline from the restored packages. The sandbox is the caller's to remove.
 */
export async function openCheckSandbox(deps: AgentDeps, access: SandboxAccess, handle: RunSandboxHandle, plan: CheckSandboxPlan): Promise<SandboxCheckHost | { skipped: string }> {
  const opened = await handle.ensureOpen();

  if (!opened.ok) {
    return { skipped: `no sandbox: ${opened.message}` };
  }

  const held = await holdSiblings(deps, access, plan);

  try {
    const problem = await preparedWith(deps, access, opened.value.id, plan, held);

    return problem ?? new SandboxCheckHost(access.client, opened.value.id, { head: plan.folder, base: baseFolderOf(plan.folder) }, { [plan.folder]: () => copyTree(deps, access, opened.value.id, plan, headTree(plan)), [baseFolderOf(plan.folder)]: () => copyTree(deps, access, opened.value.id, plan, baseTree(plan)) });
  } finally {
    deps.repoCache.release(held);
  }
}

// What stands between the sandbox and a host that can run checks: a missing sibling, a failed copy, a failed restore.
async function preparedWith(deps: AgentDeps, access: SandboxAccess, id: string, plan: CheckSandboxPlan, held: CatalogRepoRef[]): Promise<{ skipped: string } | null> {
  const missing = missingSiblings(access, plan, held);

  if (missing.length > 0) {
    return { skipped: `the sibling repos ${missing.join(", ")} are not enabled repos of the vault's catalogue` };
  }

  const problem = await firstProblem([() => copyTrees(deps, access, id, plan), () => restoreFromBase(deps, access, id, plan)]);

  return problem === null ? null : { skipped: problem };
}

// The sibling repos come from the vault's catalogue, held in the cache while they are copied.
async function holdSiblings(deps: AgentDeps, access: SandboxAccess, plan: CheckSandboxPlan): Promise<CatalogRepoRef[]> {
  const wanted = siblingNamesOf(access, plan.folder);

  if (wanted.length === 0) {
    return [];
  }

  const found = await agentRepos(deps.db, [{ vault: access.packageCache, names: wanted }]);

  await deps.repoCache.acquire(found);

  return found;
}

function missingSiblings(access: SandboxAccess, plan: CheckSandboxPlan, held: CatalogRepoRef[]): string[] {
  return siblingNamesOf(access, plan.folder).filter((name) => !held.some((ref) => ref.catalogName?.toLowerCase() === name.toLowerCase()));
}

function headTree(plan: CheckSandboxPlan): CheckTree {
  return { folder: plan.folder, path: plan.headPath, label: "the review's head" };
}

function baseTree(plan: CheckSandboxPlan): CheckTree {
  return { folder: baseFolderOf(plan.folder), path: plan.basePath, label: "the review's base" };
}

// Copying a tree in replaces the folder: nothing a build left there stays.
async function copyTree(deps: AgentDeps, access: SandboxAccess, id: string, plan: CheckSandboxPlan, tree: CheckTree): Promise<string | null> {
  const snapshot = await snapshotOf(deps.repoCache.root, { repo: plan.folder, path: tree.path }, plan.folder);
  const answer = await access.client.uploadRepo(id, tree.folder, snapshot.tar, tree.label);

  return answer.ok ? null : `copying ${tree.label} failed: ${answer.message}`;
}

async function copySibling(deps: AgentDeps, access: SandboxAccess, id: string, plan: CheckSandboxPlan, sibling: string): Promise<string | null> {
  const answer = await access.client.uploadRepo(id, sibling, (await snapshotOf(deps.repoCache.root, null, sibling)).tar, `sibling of ${plan.folder}`);

  return answer.ok ? null : `copying the sibling repo ${sibling} failed: ${answer.message}`;
}

function copyTrees(deps: AgentDeps, access: SandboxAccess, id: string, plan: CheckSandboxPlan): Promise<string | null> {
  const siblings = siblingFolders(access, plan.folder).map((sibling) => () => copySibling(deps, access, id, plan, sibling));

  return firstProblem([() => copyTree(deps, access, id, plan, headTree(plan)), () => copyTree(deps, access, id, plan, baseTree(plan)), ...siblings]);
}

function restoreFromBase(deps: AgentDeps, access: SandboxAccess, id: string, plan: CheckSandboxPlan): Promise<string | null> {
  return firstProblem(restoreTargetsOf(access, plan.folder).map((target) => () => restoreTarget(deps, access, id, plan, target)));
}

async function restoreTarget(deps: AgentDeps, access: SandboxAccess, id: string, plan: CheckSandboxPlan, target: string): Promise<string | null> {
  const siblings = siblingFolders(access, plan.folder);

  return restoreProblem(await access.client.restore(id, plan.folder, target, await baseTar(deps, plan, siblings), access.feeds, access.packageHosts, [], siblings));
}

// The repo at the base commit, with its sibling repos from the cache beside it when it has any.
async function baseTar(deps: AgentDeps, plan: CheckSandboxPlan, siblings: string[]): Promise<ReadableStream<Uint8Array>> {
  if (siblings.length > 0) {
    return workspaceSnapshot(deps.repoCache.root, [plan.folder, ...siblings], { [plan.folder]: plan.baseParent });
  }

  return (await snapshotOf(deps.repoCache.root, { repo: plan.folder, path: plan.basePath }, plan.folder)).tar;
}

function restoreProblem(answer: SandboxAnswer<RestoreResult>): string | null {
  if (!answer.ok) {
    return `the package restore could not be asked: ${answer.message}`;
  }

  const failed = answer.value.steps.filter((step) => step.exitCode !== 0);

  return answer.value.ok ? null : `the package restore from the base commit failed: ${failed.map((step) => `${step.label}: ${step.output.slice(-RESTORE_STEP_CHARS)}`).join("; ")}`;
}
