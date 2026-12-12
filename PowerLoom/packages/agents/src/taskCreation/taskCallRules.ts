// What task_create and hand_off share: the fields of a created task, the checks of them and the advice on its model.
import { evidenceInput, stepTargetProblems } from "@powerloom/core";
import { z } from "zod";
import { evidenceProblems } from "../evidence/evidenceProblems";
import type { ReadLog } from "../evidence/ReadLog";
import { missingQueryProblem, reasonInput } from "../humanTasks/humanTaskTool";
import { notePathProblem } from "../techWriter/notePaths";
import type { CreatedTask } from "./models/CreatedTask";
import type { TaskCreationLimits } from "./models/TaskCreationLimits";
import { raiseLimitAdvice } from "./raiseLimitAdvice";
import { runModelInput } from "./runModelData";
import { USER, targetOf } from "./taskTargets";

const NEW_TASK = /^new:(\d+)$/;
const ITEM_ID = /^[A-Z]{1,3}-\d+(-\d+)?$/;
export const MODEL_ADVICE = "Unless you set model (and model_effort) the child inherits one: the model of the task you are running, and inside a flow the model of the flow's target task. Pick it from how complex the child's work is, as your skill or prompt says (a cheaper model for simple, mechanical work), and leave it out to inherit. A model outside the catalog is refused with the valid ids.";

// The fields every created task carries, shared with hand_off.
export const taskFieldsInput = {
  goal: z.string().min(1).describe("The problem or question and the facts known so far; mark guesses (inferred)"),
  done_when: z.string().min(1).describe("The answer or result that closes it"),
  out_of_scope: z.string().nullable().default(null).describe("What it must not cover, e.g. a sibling task's id"),
  effort: z.enum(["lookup", "trace", "spike"]).describe("lookup: a quick check; trace: follow code, data or logs; spike: an open investigation"),
  reason: reasonInput("Why it is needed now: what its answer changes"),
  evidence: evidenceInput,
  blocking: z.boolean().describe("true when the PBI can't be developed until it is closed"),
  depends_on: z.array(z.string()).default([]).describe("Item ids, or new:<n> for a task you created earlier in this run, that must close first"),
  ...runModelInput,
};

export function taskProblems(task: CreatedTask, tasks: CreatedTask[], readLog: ReadLog, limits: TaskCreationLimits): string[] {
  return [...shapeProblems(task, limits), ...dependencyProblems(task.dependsOn, tasks.length), ...evidenceProblems(task.evidence, readLog), ...limitProblems(task, tasks, limits)];
}

function shapeProblems(task: CreatedTask, limits: TaskCreationLimits): string[] {
  return [questionForAgentProblem(task), userTaskStepsProblem(task, limits), docPathProblem(task)].filter(isProblem);
}

function questionForAgentProblem(task: CreatedTask): string | null {
  return task.kind === "question" && task.assignee !== USER ? "a question goes to the user; give an agent a task" : null;
}

function userTaskStepsProblem(task: CreatedTask, limits: TaskCreationLimits): string | null {
  if (task.assignee !== USER || task.kind !== "task") {
    return null;
  }

  return task.steps.length === 0 ? "a task for the user needs steps" : missingQueryProblem(task.steps) ?? stepTargetProblems(task.steps, limits.optionNames);
}

function docPathProblem(task: CreatedTask): string | null {
  const target = targetOf(task.assignee);

  if (!target?.needsDocPath) {
    return null;
  }

  return task.docPath ? notePathProblem(task.docPath) : `${target.type} needs doc_path: the note to fix`;
}

function dependencyProblems(dependsOn: string[], createdInRun: number): string[] {
  return dependsOn
    .filter((id) => !isKnownDependency(id, createdInRun))
    .map((id) => `depends_on "${id}" is neither an item id nor new:<n> of a task you created earlier in this run`);
}

function isKnownDependency(id: string, createdInRun: number): boolean {
  const created = NEW_TASK.exec(id);

  return created ? Number(created[1]) >= 1 && Number(created[1]) <= createdInRun : ITEM_ID.test(id);
}

// The caps stop a chain that keeps creating work (repetition and missing stop conditions are the most common
// multi-agent failures); the user is never capped, so an agent at a cap can still hand the gap to a person.
function limitProblems(task: CreatedTask, tasks: CreatedTask[], limits: TaskCreationLimits): string[] {
  if (task.assignee === USER) {
    return [];
  }

  const inRun = tasks.filter((created) => created.assignee !== USER).length;

  return [depthProblem(limits), runCapProblem(inRun, limits), pbiCapProblem(inRun, limits)].filter(isProblem);
}

function depthProblem(limits: TaskCreationLimits): string | null {
  return limits.depth >= limits.maxDepth ? `depth limit ${limits.maxDepth} reached: write the gap into your result, or ask the user; ${raiseLimitAdvice(limits, "maxDepth")}` : null;
}

function runCapProblem(inRun: number, limits: TaskCreationLimits): string | null {
  return inRun >= limits.maxPerRun ? `at most ${limits.maxPerRun} agent tasks per run` : null;
}

function pbiCapProblem(inRun: number, limits: TaskCreationLimits): string | null {
  const created = limits.createdOnPbi + inRun;

  if (created < limits.maxPerPbi) {
    return null;
  }

  return `agents already created ${created} tasks on this PBI (cap ${limits.maxPerPbi}): the work may be going in circles; hand_off to a person what is still open; ${raiseLimitAdvice(limits, "maxTasksPerPbi")}`;
}

function isProblem(problem: string | null): problem is string {
  return problem !== null;
}
