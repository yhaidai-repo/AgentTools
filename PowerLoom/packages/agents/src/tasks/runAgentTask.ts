import { readAdoSettings, withTaskModel, type AgentRunJob } from "@powerloom/core";
import { localItem } from "@powerloom/db";
import { isPaused, providerLimitOf } from "@agenttools/config";
import { eq } from "drizzle-orm";
import type { AgentDeps } from "../models/AgentDeps";
import type { AgentRunResult } from "../models/AgentRunResult";
import type { TaskContext } from "../models/TaskContext";
import type { TaskExecutor } from "../models/TaskExecutor";
import { runGenericTask } from "../generic/runGenericTask";
import { loadAgentPrompt } from "../prompts";
import { dailyGuard, loadStageSkills } from "../stage";
import type { BudgetReservation } from "@agenttools/usage";
import { blockTask, endTask, failAfterError, releaseTask, statusOf } from "./endTask";
import { maxFailuresFor } from "./maxFailuresFor";
import { modelProblemOf } from "./modelProblemOf";
import { taskInputProblem } from "./taskInputProblem";

type ItemRow = typeof localItem.$inferSelect;

// Agents with code of their own; any other agent (created in the UI) runs the generic executor (user decision 2026-10-22).
const EXECUTORS: Record<string, TaskExecutor> = {
};

// The reason PowerLoom's own Stop gives a task whose run the runner hadn't started (OrphanedTaskStop.QueuedStartReason).
const STOPPED_BEFORE_START = "stopped before the runner started it";

// One task the dispatcher validated and claimed. Rechecked here (the dispatcher's view can be a minute old), run, ended.
// Returns null when the task was handed back without a run. An unexpected error still ends the task, then fails the job.
export async function runAgentTask(deps: AgentDeps, job: AgentRunJob): Promise<AgentRunResult | null> {
  const [task] = await deps.db.select().from(localItem).where(eq(localItem.id, job.taskId));

  if (task?.status !== "in-progress") {
    console.log(`${job.agentId} ${job.taskId}: not in progress any more (${task?.status ?? "gone"}), skipped`);

    return null;
  }

  try {
    return await runChecked(deps, job.agentId, task);
  } catch (error) {
    await failAfterError(deps, task, await maxFailuresFor(deps, job.agentId), error);
    throw error;
  }
}

async function runChecked(deps: AgentDeps, agentId: string, task: ItemRow): Promise<AgentRunResult | null> {
  const context = await loadTaskContext(deps, agentId, task);

  if (await blockedByModel(deps, agentId, task, context)) {
    return null;
  }

  const start = await startDecision(context, agentId, task);

  if (!start.allowed) {
    await handBack(deps, task, start.reason);

    return null;
  }

  // The run's share of the daily budgets is held until its cost is in the store (the session saves it before the
  // executor returns), so runs starting beside it see it.
  try {
    return await isStillToRun(deps, agentId, task) ? await runReserved(deps, context, agentId, task) : null;
  } finally {
    start.reservation?.release();
  }
}

// A task stopped in PowerLoom while the runner checked it is blocked, not handed back: the dispatcher would claim it again.
async function handBack(deps: AgentDeps, task: ItemRow, reason: string): Promise<void> {
  if (await blockedByStop(deps, task)) {
    return;
  }

  await releaseTask(deps.powerloomUrl, task, reason);
}

// Rechecked once its budget is reserved: a task stopped or cancelled in PowerLoom while the runner checked it starts no run.
async function isStillToRun(deps: AgentDeps, agentId: string, task: ItemRow): Promise<boolean> {
  if (await blockedByStop(deps, task)) {
    return false;
  }

  const status = await statusOf(deps.db, task.id);

  if (status === "in-progress") {
    return true;
  }

  console.log(`${agentId} ${task.id}: not in progress any more (${status ?? "gone"}), skipped`);

  return false;
}

async function blockedByStop(deps: AgentDeps, task: ItemRow): Promise<boolean> {
  if (!deps.stop?.aborted) {
    return false;
  }

  await blockTask(deps.powerloomUrl, task, STOPPED_BEFORE_START, undefined);

  return true;
}

// A model the run can't use blocks the task with the reason before anything is reserved or started, as a provider that isn't connected does.
async function blockedByModel(deps: AgentDeps, agentId: string, task: ItemRow, context: TaskContext): Promise<boolean> {
  const problem = modelProblemOf(task.data, context.agent.model.provider);

  if (!problem) {
    return false;
  }

  const reason = `${problem}. Create a new task with a catalog model: nothing edits a task's model yet, and Re-run copies it.`;

  console.log(`${agentId} ${task.id}: ${reason}`);
  await blockTask(deps.powerloomUrl, task, reason, undefined);

  return true;
}

async function runReserved(deps: AgentDeps, context: TaskContext, agentId: string, task: ItemRow): Promise<AgentRunResult | null> {
  // Input the agent's work can't do without (a demonstration's environment): no run would get its tools, so the task is
  // blocked with what is missing instead of running and ending as if it had worked.
  const inputProblem = await taskInputProblem(context, task);

  if (inputProblem) {
    console.log(`${agentId} ${task.id}: ${inputProblem}`);
    await blockTask(deps.powerloomUrl, task, inputProblem, undefined);

    return null;
  }

  // Not connected (Settings → AI providers): the task ends at once with what to do, not as a failed attempt; a retry
  // would only fail the same way.
  const notConnected = await deps.connections.prepare(context.agent.model.provider);

  if (notConnected) {
    console.log(`${agentId} ${task.id}: ${notConnected}`);
    await blockTask(deps.powerloomUrl, task, notConnected, undefined);

    return null;
  }

  const executor = EXECUTORS[agentId] ?? runGenericTask;
  const result = await executor(context, task);

  console.log(`${agentId} ${task.id}: run ${result.runId} ${result.outcome}, $${result.costUsd.toFixed(4)}${result.error ? ` (${result.error})` : ""}`);
  await endTask(deps, context.agent, task, result);

  return result;
}

// The agent is the task's own: its chosen model (data.runModel) replaces the agent's, so every reader of the context (the
// provider hold, the connection check, the run, its record and price, the end of the task) sees the model that runs.
export async function loadTaskContext(deps: AgentDeps, agentId: string, task: ItemRow): Promise<TaskContext> {
  const configured = await deps.config.get(agentId);

  if (!configured) {
    throw new Error(`agent "${agentId}" is not configured`);
  }

  const agent = withTaskModel(configured, task.data);

  const team = (await readAdoSettings(deps.db, task.vault))?.team ?? "";
  const global = await deps.config.getGlobal();
  const framework = { text: global.framework ?? "", version: global.frameworkVersion ?? 0 };

  return {
    deps,
    agent,
    global,
    prompt: await loadAgentPrompt(agentId, { text: agent.prompt ?? "", version: agent.promptVersion ?? 0 }, { team, agent: agent.label }, framework),
    skills: await loadStageSkills(deps, agent, task.pbiId),
  };
}

type StartDecision = { allowed: true; reservation: BudgetReservation | null } | { allowed: false; reason: string };

// Paused or disabled agents, and those whose provider has reached its usage limit, don't start (a pause leaves the runs
// in progress to finish); a task handed back for a limit keeps the reset time as its reason. Otherwise the run reserves its
// per-run budget against the daily budgets, so parallel starts can't together overspend them.
export async function startDecision(context: TaskContext, agentId: string, task: ItemRow): Promise<StartDecision> {
  if (!context.agent.enabled || isPaused(context.global)) {
    return { allowed: false, reason: context.agent.enabled ? "agents are paused" : `agent "${agentId}" is disabled` };
  }

  const limit = providerLimitOf(context.global, context.agent.model.provider);

  if (limit) {
    return { allowed: false, reason: limit.reason };
  }

  const decision = await dailyGuard(context.deps, context.agent, context.global).reserve({ agent: agentId }, context.agent.budgets.perRunUsd);

  return decision.allowed ? { allowed: true, reservation: decision.reservation } : { allowed: false, reason: `budget: ${decision.reason}` };
}
