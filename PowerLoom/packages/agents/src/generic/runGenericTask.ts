import { DEFAULT_MAX_TOOL_CALLS } from "@agenttools/runtime";
import { loadWorkerResults, workerResultsBlock } from "@powerloom/core";
import { localItem, type PowerLoomDb } from "@powerloom/db";
import { AgentRunSession } from "../AgentRunSession";
import type { AgentRunInfo } from "../models/AgentRunInfo";
import type { AgentRunInput } from "../models/AgentRunInput";
import type { AgentRunResult } from "../models/AgentRunResult";
import type { RepoSource } from "../models/RepoSource";
import type { TaskContext } from "../models/TaskContext";
import type { OpenReposOptions } from "../models/OpenReposOptions";
import type { RunWriter } from "../toolset/models/RunWriter";
import type { SessionPreparation } from "../agentSessions/models/SessionPreparation";
import { TOOLS_NOT_IN_SESSION } from "../agentSessions/sessionAgent";
import { coordinationBlock } from "../coordinator/coordinationBlock";
import { projectRepoName } from "../docsRepos";
import { environmentPromptSection } from "../environment/vaultEnvironment";
import { isEarlyStop, keepsOnlyResult, stoppedResult } from "../limits/earlyStops";
import { taskPcCheckout } from "../pcCheckouts/taskPcCheckout";
import { pbiRepoSources } from "../repos/agentRepos";
import { closeRepos, noRepos, openRepos } from "../repos/openRepos";
import { reposBlock } from "../repos/reposBlock";
import { acceptanceCriteriaBlock, pbiAcceptanceCriteria } from "../tasks/userTasks";
import { noteVault } from "../techWriter/taskVault";
import { AgentToolset, grantedWriters } from "../toolset/AgentToolset";
import { recordToolOffer } from "../toolset/recordToolOffer";
import { toolsPromptSection } from "../toolset/toolsPromptSection";
import { subAgentTurnLimitOf } from "../limits/subAgentTurnLimit";
import { grantedNames, grantedPrompt } from "../grants/grantedPrompt";
import type { GenericRun } from "./models/GenericRun";
import { runContextBlock } from "./previousResult";
import { runCapabilities, workspaceInput, writerWorkspace } from "./runWorkspace";
import { settleTask } from "./settleTask";
import { numberOption } from "../stage";

type ItemRow = typeof localItem.$inferSelect;


// One task of an agent without code of its own (user decision 2026-10-22): its prompt, the framework and its skills as
// instructions; the task, the PBI's context (AgentRunSession adds it), its hand-offs and its latest result (not on Start
// over) as the first message; whatever its Config grants as tools; write_result as the run's required output. Once everything
// is committed the task is settled in one place (settleTask): done, waiting for what it handed on, or blocked, never
// done while unfinished.
export async function runGenericTask(context: TaskContext, task: ItemRow): Promise<AgentRunResult> {
  const { deps, agent } = context;
  const info: AgentRunInfo = {
    stage: agent.id,
    pbiId: task.pbiId,
    itemId: task.id,
    labels: { agent: agent.id, item: task.id },
    model: agent.model,
    promptVersion: context.prompt.version,
  };
  const run: GenericRun = { repos: noRepos(), toolset: null, writers: [] };
  const session = await AgentRunSession.begin(deps, info);

  try {
    const ran = await session.execute(info, () => prepare(context, session, task, run));

    await endAgentSessions(session, run);
    const stoppedEarly = isEarlyStop(ran.outcome);
    // Turns or time ran out, or Stop: only the result is kept, as a checkpoint. What the run staged (tasks, drafts, its
    // role's outputs) isn't committed for a run that didn't finish; the next run makes those calls again from the
    // conversation. A writer that keeps its staged output (a review's comments) commits it at any early stop, as a budget stop does.
    const isCheckpoint = keepsOnlyResult(ran.outcome, run.toolset?.keepsStagedOutput() ?? false);

    keepWhatTheStopLeft(ran.outcome, run);

    const committed = { isDone: false };
    const commit = isCheckpoint
      ? async () => { await run.toolset?.commitCheckpoint(session.runId); }
      : async () => {
        await run.toolset?.commit(session.runId, stoppedEarly);
        committed.isDone = true;
      };
    const final = await session.finish(ran, commit, stoppedEarly, isCheckpoint ? "checkpoint" : "commit");

    // Settled once everything is committed, never by a writer; a failed commit is ended by endTask as a failure.
    if (committed.isDone && run.toolset && (final.outcome === "success" || final.outcome === "budget-exceeded")) {
      await settleTask(deps, task, final.runId, { outcome: final.outcome, result: run.toolset.result.latest, writers: run.toolset.settlements(), approvalWaits: run.toolset.approvalWaits(), actionApprovalWaits: run.toolset.actionApprovalWaits(), workerTasks: run.toolset.workerTasks(), closedWorkerTasks: run.toolset.closedWorkerTasks(), leftUserChoice: run.toolset.leftUserChoice() });
    }

    return final;
  } finally {
    await cleanUpWriters(run);
    await cleanUpToolset(run);
    closeRepos(deps, run.repos);
  }
}

// Agent sessions still running are stopped before the run's cost is stored: their cost counts in its budget, and the trace says what it was.
async function endAgentSessions(session: AgentRunSession, run: GenericRun): Promise<void> {
  await run.toolset?.endSessions();

  if (session.agentSessionsCostUsd > 0) {
    await session.phase("agent-sessions", { costUsd: session.agentSessionsCostUsd });
  }
}

// A run stopped early (budget, turns, time, Stop) keeps its result, or its last words as a partial one when it wrote none, so
// the work so far isn't lost and the next run starts from it.
export function keepWhatTheStopLeft(outcome: AgentRunResult["outcome"], run: GenericRun): void {
  if (isEarlyStop(outcome) && run.toolset && !run.toolset.result.isWritten) {
    run.toolset.result.record(stoppedResult(outcome, run.toolset.meter.lastWords));
  }
}

// Each writer removes what it left behind (a checkout); one failing doesn't stop the others.
async function cleanUpWriters(run: GenericRun): Promise<void> {
  for (const writer of run.writers) {
    try {
      await writer.cleanUp?.();
    } catch (error) {
      console.error(`cleanup failed: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
}

// The toolset's own leftovers (GitHub working copies); a failure is logged, never thrown over the run's outcome.
async function cleanUpToolset(run: GenericRun): Promise<void> {
  try {
    await run.toolset?.cleanUp();
  } catch (error) {
    console.error(`toolset cleanup failed: ${error instanceof Error ? error.message : String(error)}`);
  }
}

// How the repos open: the first writer that says so decides (a PR checkout as the tools' root).
function repoOptions(task: ItemRow, runId: number, writers: RunWriter[]): OpenReposOptions {
  return Object.assign({}, ...writers.map((writer) => writer.repoOptions?.(task, runId) ?? {}));
}

// An agent session's worker is prepared like any task's agent, over a task row that is never written: no writers (nothing to
// commit but its answer), the caller's message as the first message, its own limits and budget, and none of the tools that
// create work or write outside the run.
export async function prepare(context: TaskContext, session: AgentRunSession, task: ItemRow, run: GenericRun, agentSession: SessionPreparation | null = null): Promise<AgentRunInput> {
  const { deps, agent, prompt, skills } = context;

  const writers = agentSession ? [] : grantedWriters(context, task);

  run.writers = writers;
  await session.phase("context", { task: task.id, vault: task.vault });
  run.repos = await openRepos(context, session, await repoSources(context, task, writers), { vault: task.vault, pcCheckout: taskPcCheckout(task), ...repoOptions(task, session.runId, writers) });

  const toolset = await AgentToolset.open(context, session, task, { repos: run.repos, docsRoot: taskVaultRoot(deps, task), writers, depth: chainDepth(task), isAgentSession: agentSession !== null, runLimits: agentSession ? { maxTurns: agentSession.limits.maxTurns, budgetUsd: agentSession.budgetUsd } : undefined });
  const firstMessage = agentSession?.firstMessage ?? await buildFirstMessage(deps.db, task, run, [...(await toolset.contextBlocks()), toolset.executionFlowBlock(), toolset.openItemsBlock()], toolset.webDocumentsBlock());
  const tools = agentSession ? toolset.tools(firstMessage).filter((tool) => !TOOLS_NOT_IN_SESSION.includes(tool.name)) : toolset.tools(firstMessage);
  const workspace = await writerWorkspace(writers, task);
  const capabilities = runCapabilities(agent.capabilities, workspace);
  const instructions = grantedPrompt(prompt.text, grantedNames(tools, capabilities, toolset.executionFlowBlock() === "" ? [] : ["executionFlow"]));

  run.toolset = toolset;
  // An agent session is a narrower run of the same agent: the Tools tab keeps showing what its own tasks are offered.
  if (!agentSession) {
    await recordToolOffer(deps.db, task.vault, agent.id, toolset.offered);
  }

  await session.phase("first-message", { chars: firstMessage.length });

  return {
    capabilities,
    ...workspaceInput(workspace),
    systemPrompt: [instructions, await environmentPromptSection(deps.docsRoot, deps.docsVaultName, agent.id), ...(await toolset.promptSections()), agentSession?.promptSection, skills.promptSection, toolsPromptSection(tools)].filter(Boolean).join("\n\n"),
    firstMessage,
    keptWithTask: await keptWithTask(deps.db, task, [toolset.executionFlowBlock(), toolset.openItemsBlock()].filter(Boolean).join("\n\n")),
    tools,
    limits: { ...(agentSession?.limits ?? { maxTurns: agent.limits.maxTurns, timeoutMs: agent.limits.timeoutMinutes * 60_000, maxToolCalls: numberOption(agent, "maxToolCalls", DEFAULT_MAX_TOOL_CALLS) }), subAgentMaxTurns: subAgentTurnLimitOf(agent) },
    perRunBudgetUsd: agentSession?.budgetUsd ?? agent.budgets.perRunUsd,
    observe: (event) => toolset.observe(event),
    hasRequiredOutput: () => toolset.hasResultAtEnd(),
  };
}

/** What a continued conversation is told again in place of the first message: the task's coordination record, the workers' results it
 *  waited for and, for an Auto orchestrated flow's Coordinator, what waits in its execution. */
export async function keptWithTask(db: PowerLoomDb, task: ItemRow, openItems = ""): Promise<string> {
  return [coordinationBlock(task), workerResultsBlock(await loadWorkerResults(db, task)), openItems].filter(Boolean).join("\n\n");
}

// A refinement starts a PBI's chain: the tasks it creates are depth 1. Every other task carries its depth.
function chainDepth(task: ItemRow): number | undefined {
  return task.kind === "refinement" ? 0 : undefined;
}

// A task that names a vault (a docs task on a note) works in that vault; the docs tools read it and its usage log.
function taskVaultRoot(deps: TaskContext["deps"], task: ItemRow): string | undefined {
  const vault = (task.data as { vault?: string } | null)?.vault;

  return vault ? noteVault(deps, vault).root : undefined;
}

// The PBI's repos, or the ones a task without a PBI names (the Tasks page's repo choice); plus the repo of the docs
// project a task names (its index note's `repo:`), plus what the granted writers need.
async function repoSources(context: TaskContext, task: ItemRow, writers: RunWriter[]): Promise<RepoSource[]> {
  const fromWriters = (await Promise.all(writers.map((writer) => writer.repoSources?.(task) ?? []))).flat();
  const data = (task.data ?? {}) as { repos?: string[]; project?: string };
  const projectRepo = data.project ? await projectRepoName(taskVaultRoot(context.deps, task) ?? context.deps.docsRoot, data.project) : null;
  const fromProject: RepoSource[] = projectRepo ? [{ vault: task.vault, names: [projectRepo] }] : [];
  const own: RepoSource[] = task.pbiId !== null ? await pbiRepoSources(context.deps.db, task.pbiId) : [{ vault: task.vault, names: data.repos ?? [] }];

  return [...fromProject, ...own, ...fromWriters];
}

export async function buildFirstMessage(db: PowerLoomDb, task: ItemRow, run: GenericRun, writerBlocks: string[], webDocuments: string): Promise<string> {
  return [
    taskBlock(task),
    acceptanceCriteriaBlock(task, await pbiAcceptanceCriteria(db, task)),
    ...writerBlocks,
    // The task row was read before the run began, so it still holds the Start over the run clears.
    await runContextBlock(db, task),
    coordinationBlock(task),
    webDocuments,
    reposBlock(run.repos),
    "Work on the task. Record what you have early with write_result (status partial), then call it again with the final result: each call replaces the last, and the last one is the run's result.",
  ].filter(Boolean).join("\n\n");
}

function taskBlock(task: ItemRow): string {
  const data = (task.data ?? {}) as { why?: string; reason?: string; outOfScope?: string; effort?: string; evidence?: unknown[]; dependsOn?: string[]; blocking?: boolean };
  const lines = [
    `Id: ${task.id}`,
    `Kind: ${task.kind}`,
    `Title: ${task.title}`,
    ...(data.reason || data.why ? [`Why: ${data.reason || data.why}`] : []),
    ...(data.outOfScope ? [`Out of scope: ${data.outOfScope}`] : []),
    ...(data.effort ? [`Effort: ${data.effort}`] : []),
    ...(data.blocking !== undefined ? [`Blocking: ${data.blocking}`] : []),
    ...(data.dependsOn?.length ? [`Depends on: ${data.dependsOn.join(", ")}`] : []),
    ...(data.evidence?.length ? [`Evidence: ${JSON.stringify(data.evidence)}`] : []),
  ];

  return ["<task>", ...lines, "", task.body ?? "", "</task>"].join("\n");
}
