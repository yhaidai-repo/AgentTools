import { randomUUID } from "node:crypto";
import type { AgentDefinition } from "@agenttools/config";
import { defineTool, type ToolDefinition } from "@agenttools/runtime";
import { COORDINATION_LIMITS, COORDINATION_PLAN_STATES, type CoordinationPlanItem, type RunStep } from "@powerloom/core";
import { z } from "zod";
import { commitRunOutputs } from "../outputs/commitRunOutputs";
import type { RunOutput } from "../outputs/models/RunOutput";
import { hasCoordinatorTools } from "./coordinatorTools";
import type { CoordinationRecordTarget } from "./models/CoordinationRecordTarget";

export const RECORD_DECISION_TOOL = "record_decision";
export const PLAN_UPDATE_TOOL = "plan_update";

const DECISION_INPUT = {
  what: z.string().trim().min(1).max(COORDINATION_LIMITS.what).describe("The decision in one or two sentences, e.g. The planner plans the export before anyone builds it"),
  why: z.string().trim().min(1).max(COORDINATION_LIMITS.why).describe("Why: the facts and evidence it rests on, and what was rejected"),
  assumption: z.boolean().describe("true when it is an assumption you took without asking a person, as on an Auto run; false when the task, its evidence or a person settled it"),
};

const PLAN_INPUT = {
  items: z.array(z.object({
    item: z.string().trim().min(1).max(COORDINATION_LIMITS.planItem).describe("One piece of the work"),
    state: z.enum(COORDINATION_PLAN_STATES),
  })).max(COORDINATION_LIMITS.planItems).describe("The whole checklist in order, finished items too; it replaces the one the task keeps, and an empty list clears it"),
};

// The Coordinator tools that keep a record with the run's task, for the user and the task's later runs. Each call writes at once, so
// the record stands when the run is stopped before its commit, and a continued run never makes the call again.
export function createCoordinationRecordTools(agent: AgentDefinition, target: () => CoordinationRecordTarget): ToolDefinition<any>[] {
  if (!hasCoordinatorTools(agent)) {
    return [];
  }

  const records = target();

  return [recordDecisionTool(records), planUpdateTool(records)];
}

function recordDecisionTool(target: CoordinationRecordTarget) {
  return defineTool({
    name: RECORD_DECISION_TOOL,
    annotations: { readOnly: false, destructive: false },
    description: `Record a decision that must outlive your run: what you decided, why, and whether it is an assumption you took without a person. It is kept with your task at once, shown to the user, and read by the task's later runs in their first message. A recorded decision can't be edited or removed (record the new one when you change your mind); a task keeps at most ${COORDINATION_LIMITS.decisions}.`,
    input: DECISION_INPUT,
    handler: async (input) => keepDecision(target, { what: input.what, why: input.why, assumption: input.assumption }),
  });
}

/** Keeps one decision with the run's task at once (what record_decision does, and what a review tool did for the log); a refusal is the agent's to read. */
export async function keepDecision(target: CoordinationRecordTarget, decision: { what: string; why: string; assumption: boolean }): Promise<{ text: string; isError?: boolean }> {
  const step = { rootRunId: target.runId, stepKey: `coordination-decision:${randomUUID()}` };

  return keep(target, step, { kind: "coordination-decision", payload: decision }, "Recorded with your task.");
}

function planUpdateTool(target: CoordinationRecordTarget) {
  return defineTool({
    name: PLAN_UPDATE_TOOL,
    annotations: { readOnly: false, destructive: false },
    description: `Save your checklist for this task: each item and its state (${COORDINATION_PLAN_STATES.join(", ")}). Send the whole list each time, when you plan and again as items change: the call replaces the saved one. It is kept with your task at once, shown to the user, and read by the task's later runs in their first message. At most ${COORDINATION_LIMITS.planItems} items.`,
    input: PLAN_INPUT,
    handler: async (input) => keep(target, null, { kind: "coordination-plan", payload: { items: input.items } }, savedText(input.items)),
  });
}

// A refusal (a full decision log, a run without a task) or a PowerLoom that can't be reached is the agent's to read: nothing was kept.
async function keep(target: CoordinationRecordTarget, step: RunStep | null, output: RunOutput, kept: string): Promise<{ text: string; isError?: boolean }> {
  try {
    await commitRunOutputs(target.powerloomUrl, target.runId, step, [output], target.fetcher);
  } catch (error) {
    return { text: `Not recorded: ${error instanceof Error ? error.message : String(error)}`, isError: true };
  }

  return { text: kept };
}

function savedText(items: readonly CoordinationPlanItem[]): string {
  if (items.length === 0) {
    return "Cleared your task's checklist.";
  }

  return `Saved your task's checklist: ${items.filter((item) => item.state === "done").length} of ${items.length} done.`;
}
