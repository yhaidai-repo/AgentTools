import { PLAN_CHECK_VERDICTS, PLAN_MODE_LEVELS, planModeLevelOf, type PlanContent, type PlanMode, type PlanModeLevel } from "@powerloom/db";
import { defineTool, type ToolDefinition } from "@agenttools/runtime";
import { z } from "zod";
import type { PlanDraft } from "./models/PlanDraft";
import type { PlanModeResult } from "./models/PlanModeResult";
import type { PlanningFolder } from "./models/PlanningFolder";
import { readPlan } from "./readPlan";
import { quickTaskFolder } from "./readQuickPlan";

// What the repo's configured commands leave out of a plan: notes for its assumptions (planCoverage).
type PlanCoverage = (content: PlanContent) => Promise<string[]>;

// The planning agent's output tools. plan_mode records how much of GSD the plan uses; the plan itself is read from the
// worktree's .planning/ (what GSD wrote), so the stored plan is the one implementation will execute; the agent adds only
// what no file holds. Nothing is written until the run succeeds.
export function createPlanTools(draft: PlanDraft, folder: () => PlanningFolder | null, coverage: PlanCoverage = async () => []): ToolDefinition<any>[] {
  return [writePlanTool(draft, folder, coverage), planModeTool(draft)];
}

function planModeTool(draft: PlanDraft) {
  return defineTool({
    name: "plan_mode",
    annotations: { readOnly: false },
    description: "Record how much of GSD this plan uses, chosen with the rubric of the planning checklist, before any GSD step: trivial, medium or large. Another call may only raise the level (trivial, medium, large); a lower one is refused. Raising it drops a plan already saved with write_plan: plan again, then call write_plan again.",
    input: {
      mode: z.enum(PLAN_MODE_LEVELS).describe("trivial: a few named changes, no GSD; medium: GSD's quick planner and one executor; large: the full phase path"),
      reason: z.string().min(1).describe("Which rubric limits the work stays within, or the one it exceeds, in 1-2 sentences"),
    },
    handler: async (input) => {
      const result = nextMode(draft.mode, input.mode, input.reason);

      if (!result.ok) {
        return { text: result.problem, isError: true };
      }

      if (planModeLevelOf(result.mode) !== planModeLevelOf(draft.mode)) {
        draft.plan = null;
      }

      draft.mode = result.mode;

      return { text: `Mode: ${input.mode}.` };
    },
    replayOnResume: true,
  });
}

function writePlanTool(draft: PlanDraft, folder: () => PlanningFolder | null, coverage: PlanCoverage) {
  return defineTool({
    name: "write_plan",
    annotations: { readOnly: false },
    description: "Save the plan of the PBI or task you work on once GSD has planned it: for a large plan once /gsd-plan-phase has planned every roadmap phase (the plans, waves, tasks, decisions and requirements coverage are read from .planning/); for a trivial or medium plan (plan_mode) name quick_task, the .planning/quick/ folder whose <id>-PLAN.md is the plan. You add the summary, the plan checker's last verdict and the style defaults you took. Another call replaces the earlier one. Don't call it while a fact the plan depends on is open: hand_off the questions instead.",
    input: {
      summary: z.string().min(1).describe("What the plan does and why this way, in 3-6 sentences, for the person who reviews it"),
      checker_verdict: z.enum(PLAN_CHECK_VERDICTS).describe("The last gsd-plan-checker return: passed (## VERIFICATION PASSED), issues (## ISSUES FOUND), not-run"),
      checker_issues: z.array(z.string()).default([]).describe("The issues it still lists, one line each; empty when it passed"),
      assumptions: z.array(z.string()).default([]).describe("Every style-level default you took instead of asking, and each [auto] choice you kept without evidence; facts the plan depends on are questions, never assumptions"),
      quick_task: z.string().optional().describe("A trivial or medium plan only: the .planning/quick/<dir> folder of the quick task whose <id>-PLAN.md is the plan; leave out for a large plan"),
    },
    handler: async (input) => {
      const planning = folder();

      if (!planning) {
        return { text: "Not saved: this run has no worktree with a .planning/ folder.", isError: true };
      }

      const planMode = modeToStore(draft.mode, input.quick_task);

      if (!planMode.ok) {
        return { text: `Not saved: ${planMode.problem}.`, isError: true };
      }

      const reading = await readPlan(planning, { summary: input.summary, checker: { verdict: input.checker_verdict, issues: input.checker_issues }, assumptions: input.assumptions, mode: planMode.mode });

      if (!reading.ok) {
        return { text: `Not saved: ${reading.problem}.`, isError: true };
      }

      const notes = await coverage(reading.content);

      draft.plan = { content: { ...reading.content, assumptions: [...reading.content.assumptions, ...notes] }, inspect: reading.inspect };

      return { text: savedText(draft) };
    },
    replayOnResume: true,
  });
}

// The mode after a plan_mode call: the first call sets it, the same level only updates the reason (so a replay changes
// nothing), a higher one keeps the level chosen first in raisedFrom, a lower one is refused.
function nextMode(current: PlanMode | undefined, level: PlanModeLevel, reason: string): PlanModeResult {
  if (!current) {
    return { ok: true, mode: { level, reason } };
  }

  const step = PLAN_MODE_LEVELS.indexOf(level) - PLAN_MODE_LEVELS.indexOf(current.level);

  if (step < 0) {
    return { ok: false, problem: `Not changed: the mode is already ${current.level}; it is only raised, never lowered.` };
  }

  return { ok: true, mode: step === 0 ? { ...current, reason } : { level, reason, raisedFrom: current.raisedFrom ?? current.level } };
}

// The mode write_plan stores: none without plan_mode (the large path, as before modes); for a trivial or medium plan the
// chosen mode with the quick task folder, which only such a plan has.
function modeToStore(mode: PlanMode | undefined, quickTask: string | undefined): PlanModeResult {
  if (!mode || mode.level === "large") {
    return quickTask ? { ok: false, problem: "quick_task belongs to a trivial or medium plan, and this plan is large" } : { ok: true, mode };
  }

  const folder = quickTaskFolder(quickTask ?? "");

  return folder ? { ok: true, mode: { ...mode, quickTask: folder } } : { ok: false, problem: `a ${mode.level} plan needs quick_task, the .planning/quick/<dir> folder of its PLAN.md` };
}

function savedText(draft: PlanDraft): string {
  const content = draft.plan!.content;
  const uncovered = content.requirements.filter((requirement) => requirement.plans.length === 0).map((requirement) => requirement.id);
  const coverage = uncovered.length > 0 ? ` Not covered by any plan: ${uncovered.join(", ")}.` : "";

  return `Plan saved: ${content.plans.length} plans, ${content.decisions.length} decisions, ${content.requirements.length} requirements.${coverage}`;
}
