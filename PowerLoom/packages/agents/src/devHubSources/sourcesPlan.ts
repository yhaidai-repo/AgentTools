import type { AgentDeps } from "../models/AgentDeps";
import type { DevHubAccess } from "../models/DevHubAccess";
import type { OutsideAccessContext } from "../models/OutsideAccessContext";
import { isBuildApproved } from "./buildApproval";
import { askForBuildApproval } from "./buildApprovalTask";
import type { SourcesPlan } from "./models/SourcesPlan";
import type { UnpushedBranch } from "./models/UnpushedBranch";
import type { LocalChanges } from "./models/LocalChanges";
import { localChangesAmong, taskPcCheckoutOf } from "./localChanges";
import { candidateRepos, unpushedAmong } from "./unpushedBranches";
import type { CatalogRepoRef } from "../repos/agentRepos";

const SHOWN_FILES = 8;

/** What start_stack does about `branch` before it takes a lease or starts anything: nothing when no repo has it only in the runner's clone; refuses (with the reason and what a person does) while the
 *  vault's setting is off or while the branch changes control or build files no person approved; otherwise the branches to import. The repos are held while they are looked at, and a failure to look
 *  (offline, a fetch refused) is a refusal too, never an exception. Without a branch or a database there is nothing to plan. With Read PC checkouts ticked
 *  (`readsPcCheckouts`), uncommitted edits and the PC checkout the task names count too (localChangesAmong); a task that names one is refused without it. */
export async function planSources(deps: AgentDeps, access: DevHubAccess, context: OutsideAccessContext, branch: string | undefined, readsPcCheckouts = false): Promise<SourcesPlan> {
  if (!branch || !deps.db || !deps.repoCache) {
    return { kind: "none" };
  }

  try {
    return await planHeld(deps, access, context, branch, readsPcCheckouts);
  } catch (error) {
    return refused(`${branch} could not be checked for a build on this PC: ${(error as Error).message.replace(/\.$/, "")}.`);
  }
}

async function planHeld(deps: AgentDeps, access: DevHubAccess, context: OutsideAccessContext, branch: string, readsPcCheckouts: boolean): Promise<SourcesPlan> {
  const pcCheckout = await taskPcCheckoutOf(deps, context);

  if (pcCheckout !== null && !readsPcCheckouts) {
    return refused(`This task names a checkout on this PC (${pcCheckout}), and this agent may not read PC checkouts. A person ticks 'Read PC checkouts' in its Config, then Re-runs.`);
  }

  const repos = await candidateRepos(deps, context);

  await deps.repoCache.acquire(repos);

  try {
    const changes = await branchesToSend(deps, context, repos, branch, readsPcCheckouts ? { pcCheckout } : null);

    return withLocalChanges(await planFor(deps, access, context, changes.branches), changes);
  } finally {
    deps.repoCache.release(repos);
  }
}

// Without Read PC checkouts only branches the runner alone has are sent, as before.
async function branchesToSend(deps: AgentDeps, context: OutsideAccessContext, repos: CatalogRepoRef[], branch: string, pc: { pcCheckout: string | null } | null): Promise<LocalChanges> {
  return pc === null ? { branches: await unpushedAmong(deps, context, repos, branch), checkouts: [], notes: [] } : localChangesAmong(deps, context, repos, branch, pc.pcCheckout);
}

function withLocalChanges(plan: SourcesPlan, changes: LocalChanges): SourcesPlan {
  if (plan.kind === "refused") {
    return plan;
  }

  const notes = changes.notes.length > 0 ? { notes: changes.notes } : {};
  const checkouts = changes.checkouts.length > 0 ? { checkouts: changes.checkouts } : {};

  return { ...plan, ...notes, ...checkouts };
}

/** The plan for branches already found to be only in the runner's clone. */
export async function planFor(deps: AgentDeps, access: DevHubAccess, context: OutsideAccessContext, branches: UnpushedBranch[]): Promise<SourcesPlan> {
  if (branches.length === 0) {
    return { kind: "none" };
  }

  return (await refusalFor(deps, access, context, branches)) ?? { kind: "import", branches };
}

async function refusalFor(deps: AgentDeps, access: DevHubAccess, context: OutsideAccessContext, branches: UnpushedBranch[]): Promise<SourcesPlan | null> {
  if (!access.buildUnpushedBranches) {
    return refused(settingOff(branches));
  }

  for (const unpushed of branches) {
    const risky = await deps.repoCache.buildFileChanges(unpushed.repo, unpushed.base, unpushed.sha);

    if (risky.length > 0 && !(await isBuildApproved(deps.db, context.vault, unpushed.repo.name, unpushed.sha, context.taskId))) {
      return refused(await needsApproval(deps, context, unpushed, risky));
    }
  }

  return null;
}

function refused(text: string): SourcesPlan {
  return { kind: "refused", result: { text: `${text} Nothing was started.`, isError: true, refusal: text } };
}

function namesOf(branches: UnpushedBranch[]): string {
  return branches.map((entry) => `${entry.branch} of ${entry.repo.name}`).join(", ");
}

function settingOff(branches: UnpushedBranch[]): string {
  return `${namesOf(branches)} exists only in PowerLoom's runner (it is not pushed), and this vault does not build unpushed branches on this PC. A person turns on Settings → DevHub → "Build unpushed PowerLoom branches on this PC", or pushes the branch; don't ask for a push to get around it.`;
}

// The task is the approval: a person closes it with Approve for this very commit, and the agent's task runs again then.
async function needsApproval(deps: AgentDeps, context: OutsideAccessContext, unpushed: UnpushedBranch, risky: string[]): Promise<string> {
  const shown = risky.slice(0, SHOWN_FILES).map((path) => JSON.stringify(path)).join(", ");
  const more = risky.length > SHOWN_FILES ? ` and ${risky.length - SHOWN_FILES} more` : "";
  const reason = `${unpushed.branch} of ${unpushed.repo.name} changes files that decide what a build or an agent runs on this PC (${shown}${more}), so it is not built until a person approves the commit ${unpushed.sha.slice(0, 12)}.`;

  try {
    const task = await askForBuildApproval(deps, context, { repo: unpushed.repo.name, branch: unpushed.branch, sha: unpushed.sha, files: risky });

    return `${reason} Task ${task.id} asks a person to approve it, and your task runs again once it's closed: go on with what you have and name the gap in your output. A new commit needs a new approval, or take those files out of the branch.`;
  } catch (error) {
    console.error(`build approval for ${unpushed.repo.name}@${unpushed.sha} (run ${context.runId}) not written:`, error);

    return `${reason} No task could be created to ask: name the gap in your output.`;
  }
}
