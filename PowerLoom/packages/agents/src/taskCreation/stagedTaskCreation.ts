import { z } from "zod";
import type { DuplicateGuard } from "../DuplicateGuard";
import type { Outcome } from "@powerloom/core";
import type { ReadLog } from "../evidence/ReadLog";
import type { StagedCall } from "../models/StagedCall";
import { normalizeNotePath } from "../techWriter/notePaths";
import { noteCheckedTask } from "./noteCheckedTask";
import type { CreatedTask } from "./models/CreatedTask";
import type { TaskCreationLimits } from "./models/TaskCreationLimits";
import type { TaskTarget } from "./models/TaskTarget";
import type { WorkerCallGuard } from "./models/WorkerCallGuard";
import { allowedTargets } from "./taskTargets";
import { loopProblems, type LoopGuard } from "./loopProblems";
import type { JoinGuard } from "./joinNote";
import { chosenRunModel, runModelProblems } from "./runModelData";
import { MODEL_ADVICE, taskFieldsInput, taskProblems } from "./taskCallRules";

const EXAMPLE = JSON.stringify({
  assignee: "research",
  title: "Why do expired orders stay open?",
  goal: "The grid shows orders past their expiry date (S0). What should archive them is unknown.",
  done_when: "The writer that should change their state is named, with evidence, and why it did not run.",
  out_of_scope: "Where the grid reads them",
  effort: "trace",
  reason: "The fix depends on the cause.",
  evidence: [{ source: "S0", ref: "PBI description", note: "the symptom as reported" }],
  blocking: true,
  depends_on: [],
});

type Input = z.infer<z.ZodObject<ReturnType<typeof inputShape>>>;

// A run's call of task.create (chaining v2): work for another agent, among the task types the agent's config lets it
// create; any agent that handles the type takes it. Nothing waits for it: handing work on, to an agent or a person, is
// hand_off's (user decision 2026-10-28). Tasks are only noted here; the run's commit writes them.
export function stagedTaskCreation(canAssign: string[], tasks: CreatedTask[], guard: DuplicateGuard, readLog: ReadLog, limits: TaskCreationLimits, loopGuard?: LoopGuard, workerGuard?: WorkerCallGuard, joinGuard?: JoinGuard, documentGuard?: (task: CreatedTask) => string | null): StagedCall<Input> {
  const targets = allowedTargets(canAssign);

  return {
    description: describeTool(targets, limits),
    input: z.object(inputShape(targets)),
    note: async (input) => {
      const task = toCreatedTask(input);

      const problems = [...runModelProblems(input), ...taskProblems(task, tasks, readLog, limits), ...await loopProblems(task, tasks, loopGuard)];

      const documentProblem = documentGuard?.(task);

      if (documentProblem) {
        problems.push(documentProblem);
      }

      return outcomeOf(await noteCheckedTask(task, problems, tasks, guard, workerGuard, joinGuard));
    },
  };
}

function outcomeOf({ text, isError }: { text: string; isError?: boolean }): Outcome<{ text: string }> {
  return isError ? { ok: false, error: text } : { ok: true, value: { text } };
}

function inputShape(targets: TaskTarget[]) {
  const assignees = targets.map((target) => target.type) as [string, ...string[]];

  return {
    assignee: z.enum(assignees).describe("The task type; any agent taking that type picks it up"),
    title: z.string().min(1).max(120),
    ...taskFieldsInput,
    doc_path: z.string().nullable().default(null).describe("Docs tasks: the note's path in the docs vault, e.g. shop/orders/note.md"),
  };
}

function describeTool(targets: TaskTarget[], limits: TaskCreationLimits): string {
  const agents = targets.map((target) => `- ${target.type}: ${target.purpose}`);

  return [
    "Create a task for another agent that nothing in your run waits for; to hand your work on, or to ask an agent or the user and wait for the answer, use hand_off.",
    "Task types (picked up by any agent taking that type):",
    ...agents,
    "Give the problem and its evidence, not your guess. Name what it depends on, and mark it blocking when the PBI can't be developed without it.",
    MODEL_ADVICE,
    `Yours would be depth ${limits.depth + 1} of ${limits.maxDepth}; at most ${limits.maxPerRun} agent tasks per run.`,
    `Example: ${EXAMPLE}`,
  ].join("\n");
}

function toCreatedTask(input: Input): CreatedTask {
  return {
    assignee: input.assignee,
    kind: "task",
    title: input.title,
    goal: input.goal,
    doneWhen: input.done_when,
    outOfScope: input.out_of_scope,
    effort: input.effort,
    reason: input.reason,
    evidence: input.evidence,
    blocking: input.blocking,
    dependsOn: input.depends_on,
    options: [],
    steps: [],
    form: null,
    docPath: input.doc_path === null ? null : normalizeNotePath(input.doc_path),
    handoff: null,
    runModel: chosenRunModel(input),
  };
}
