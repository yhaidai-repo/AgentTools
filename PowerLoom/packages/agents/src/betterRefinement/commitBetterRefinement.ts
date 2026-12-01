import { runModelOf, type ApprovalMode } from "@powerloom/core";
import type { RunOutput } from "../outputs/models/RunOutput";
import { pagesOutput } from "../relevantPages";
import { followUpExecutionId, followUpItem } from "../refinement/refinementFollowUp";
import type { RefinementFollowUp } from "../refinement/models/RefinementFollowUp";
import type { CreatedTask } from "../taskCreation/models/CreatedTask";
import { USER } from "../taskCreation/taskTargets";
import type { BetterRefinementDraft } from "./models/BetterRefinementDraft";
import type { RefinementTask } from "./models/RefinementTask";
import type { RefinementDetails } from "./models/RefinementDetails";

const NEW_TASK = /new:(\d+)/g;

type Refinement = NonNullable<BetterRefinementDraft["refinement"]>;

// The outputs of a run's refinement (stage 2b, 2026-10-23: a granted writer; blockers point at the tasks), for PowerLoom to write in
// one step with the tasks the run created (KI-017: a save that fails takes them back): the refinement version with its details, the
// repo confirmation, the follow-up refinement when it handed work to the user (not after a budget stop: the user Re-runs that),
// handed on to with a continue hand-off, the recommended skills (they replace the PBI's list only until the user saved one) and the pages.
export function refinementOutputs(
  task: RefinementTask & { vault: string },
  runId: number,
  draft: { refinement: Refinement; pages: BetterRefinementDraft["pages"] },
  created: { tasks: CreatedTask[]; taskIds: string[] },
  extra: { agent: string; docsRead: string[]; documented: Map<string, string>; docsVault: string; stoppedEarly: boolean; approval?: ApprovalMode },
): RunOutput[] {
  const refinement = withTaskIds(draft.refinement, created.taskIds);
  const followUp = extra.stoppedEarly ? [] : followUpOutputs(followUpOf(task, runId, created.tasks, created.taskIds), extra.agent, extra.approval);

  return [
    { kind: "refinement", payload: refinementPayload(task.pbiId, refinement, extra.docsRead) },
    { kind: "repo-confirmation", payload: { pbiId: task.pbiId, names: refinement.repos.map((repo) => repo.name), documented: Object.fromEntries(extra.documented) } },
    ...followUp,
    { kind: "pbi-skills", payload: { adoId: task.pbiId, skills: refinement.skills.map(({ name, reason }) => ({ name, reason })) } },
    pagesOutput(task.pbiId, draft.pages, "refinement"),
  ];
}

function refinementPayload(pbiId: number, refinement: Refinement, docsRead: string[]): object {
  const { summary, scopeIn, scopeOut, acGaps, dependencies, repos, assumptions, relevantDocs, skills } = refinement;

  return { pbiId, summary, scopeIn, scopeOut, acGaps, dependencies, repos, assumptions, relevantDocs, docsRead, skills, details: refinement.details ?? null };
}

// Written in the follow-up's flow execution, so nothing is written for one that was cancelled meanwhile.
function followUpOutputs(followUp: RefinementFollowUp & { taskId: string }, agent: string, approval?: ApprovalMode): RunOutput[] {
  const item = followUpItem(followUp, agent, approval);

  return item ? [{ kind: "items", payload: { executionId: followUpExecutionId(followUp), items: [item] } }] : [];
}

// `taskIds` are the created tasks' ids (or `new:<n>` while PowerLoom has not numbered them), in the order of `tasks`.
export function followUpOf(task: RefinementTask, runId: number, tasks: CreatedTask[], taskIds: string[]): RefinementFollowUp & { taskId: string } {
  const idsFor = (assignee: string) => taskIds.filter((_, index) => tasks[index].assignee === assignee);

  return { pbiId: task.pbiId, runId, taskId: task.id, userItemIds: idsFor(USER), agentItemIds: idsFor("research"), planningQueued: tasks.some((created) => created.assignee === "planning"), runModel: runModelOf(task.data ?? null), flow: task.flow ?? null };
}

// A blocker names its task as new:<n> until the commit numbers it; both the details and the readable dependencies get the id.
export function withTaskIds(refinement: Refinement, taskIds: string[]): Refinement {
  const resolve = (text: string) => text.replaceAll(NEW_TASK, (ref, n: string) => taskIds[Number(n) - 1] ?? ref);
  const details: RefinementDetails = { ...refinement.details, blockers: refinement.details.blockers.map((blocker) => ({ ...blocker, resolvedBy: resolve(blocker.resolvedBy) })) };

  const acGaps = refinement.acGaps.map((gap) => ({ ...gap, suggestion: resolve(gap.suggestion) }));

  return { ...refinement, acGaps, dependencies: refinement.dependencies.map(resolve), details };
}
