import { ITEM_TEXT_LIMITS, approvalForm, approvalSteps, optionalAnswerForm, type AnswerForm } from "@powerloom/core";
import { HANDOFF_GATES, HANDOFF_INTENTS } from "@powerloom/db";
import { defineTool, type ToolDefinition } from "@agenttools/runtime";
import { z } from "zod";
import type { DuplicateGuard } from "../DuplicateGuard";
import type { ReadLog } from "../evidence/ReadLog";
import { checkedForm } from "../forms/checkedForm";
import { stepInput } from "../humanTasks/humanTaskTool";
import { normalizeNotePath } from "../techWriter/notePaths";
import { MODEL_ADVICE, taskFieldsInput, taskProblems } from "../taskCreation/taskCallRules";
import type { JoinGuard } from "../taskCreation/joinNote";
import { chosenRunModel, runModelProblems } from "../taskCreation/runModelData";
import type { CreatedTask } from "../taskCreation/models/CreatedTask";
import type { TaskCreationLimits } from "../taskCreation/models/TaskCreationLimits";
import type { TaskTarget } from "../taskCreation/models/TaskTarget";
import { loopProblems, type LoopGuard } from "../taskCreation/loopProblems";
import { noteCheckedTask } from "../taskCreation/noteCheckedTask";
import type { WorkerCallGuard } from "../taskCreation/models/WorkerCallGuard";
import { PERSON, USER, allowedTargets, assigneeProblems } from "../taskCreation/taskTargets";
import { earlierItemProblems, handoffProblems } from "./handoffProblems";
import type { RefusedUserChoices } from "./RefusedUserChoices";
import type { HandOffGuard } from "./models/HandOffGuard";

const NEW_TASK = /^new:\d+$/;

const EXAMPLE = JSON.stringify({
  to: "person",
  item: "task",
  intent: "review",
  gate: "approve",
  title: "Review the plan for expired orders",
  package: { body: "The plan archives orders past their expiry in OrderArchiver (plan step 2). Check the cut-off.", results: ["RUN-812"], items: [], notes: ["shop/orders/expiry.md"] },
  goal: "Approve the plan or name the changes.",
  done_when: "approve, or the changes to make",
  effort: "lookup",
  reason: "Implementation starts only on an approved plan.",
  evidence: [{ source: "S0", ref: "PBI description", note: "orders past their expiry stay open" }],
  blocking: true,
});

type Input = z.infer<z.ZodObject<ReturnType<typeof inputShape>>>;

// The one hand-off tool every agent gets (user decision 2026-10-28): it hands work on to an agent task type the config
// allows or to a person (a human task or a question), with a package and what it asks. The run's commit creates the
// item, records the hand-off and the dependency; the task's settlement follows the intent.
export function createHandOffTool(canAssign: string[], tasks: CreatedTask[], guard: DuplicateGuard, readLog: ReadLog, limits: TaskCreationLimits, loopGuard?: LoopGuard, workerGuard?: WorkerCallGuard, joinGuard?: JoinGuard, writerGuard?: HandOffGuard, refusedChoices?: RefusedUserChoices): ToolDefinition<any> {
  const targets = allowedTargets(canAssign);
  const checkAndNote = async (input: Input, isLive: boolean) => {
    const form = checkedForm(input.form);

    if (!form.ok) {
      return { text: `Not created, fix and retry: ${form.error}`, isError: true };
    }

    const task = toCreatedTask(input, form.value);
    const problems = [...(input.to === PERSON ? [] : runModelProblems(input)), ...(isLive ? earlierItemProblems(input) : []), ...handoffProblems(input, tasks.length), ...assigneeProblems(task.assignee, targets), ...taskProblems(task, tasks, readLog, limits), ...await loopProblems(task, tasks, loopGuard)];

    const writerProblem = writerGuard?.(task, tasks);

    if (writerProblem) {
      problems.push(writerProblem);
    }

    return noteCheckedTask(task, problems, tasks, guard, workerGuard, joinGuard);
  };

  const handOff = async (input: Input, isLive: boolean) => {
    const result = await checkAndNote(input, isLive);

    if (input.user_decides) {
      refusedChoices?.record(input.title, result.isError === true);
    }

    return result;
  };

  return defineTool({
    name: "hand_off",
    annotations: { readOnly: false },
    description: describeTool(targets),
    input: inputShape(targets),
    handler: (input: Input) => handOff(withListDefaults(input), true),
    replayHandler: (input: Input) => handOff(withListDefaults(input), false),
    replayOnResume: true,
  });
}

// A call recorded before blocked_by existed, or by a caller that skips the schema's defaults, lacks the lists: empty ones.
function withListDefaults(input: Input): Input {
  return { ...input, depends_on: input.depends_on ?? [], blocked_by: input.blocked_by ?? [] };
}

function inputShape(targets: TaskTarget[]) {
  const receivers: [string, ...string[]] = [PERSON, ...targets.map((target) => target.type)];

  return {
    to: z.enum(receivers).describe("person, or the task type an agent takes"),
    item: z.enum(["task", "question"]).default("task").describe("For a person: a task to do, or a question to answer"),
    intent: z.enum(HANDOFF_INTENTS).describe("continue: the target carries the work on and you are done; ask: you wait for its answer and run again; review: a person reviews your output; return: send the work back upstream and you are done"),
    gate: z.enum(HANDOFF_GATES).default("none").describe("approve: what depends on it starts only once the person approves; answer: only once it is answered; none: once it closes in any way"),
    title: z.string().min(1).max(120),
    package: z.object({
      body: z.string().min(1).describe("Markdown the target reads first: what you did, what you hand over, what is still open"),
      results: z.array(z.string()).default([]).describe("Run results it should read with ref_read, as RUN-<id>"),
      items: z.array(z.string()).default([]).describe("Items it should read with ref_read, as TASK-<id> or the item id, or new:<n> of a task you created earlier in this run"),
      notes: z.array(z.string()).default([]).describe("Docs vault notes it should read, e.g. shop/orders/note.md"),
    }),
    ...taskFieldsInput,
    depends_on: z.array(z.string()).default([]).describe("new:<n> of a task or hand-off you made earlier in this run that must close before the receiver starts, e.g. the review it waits for. An item that existed before your run goes in blocked_by, or in package.items when the receiver only reads it"),
    blocked_by: z.array(z.string()).default([]).describe("Items that existed before your run (ids such as Q-30474-004) the receiver can't start until they close. Only real blockers: an item you mention or the receiver reads goes in package.items, which holds nothing"),
    goal: z.string().min(1).describe(`The problem and the facts known so far; mark guesses (inferred). For item question: the question itself, 1-2 sentences, at most ${ITEM_TEXT_LIMITS.question} characters; the facts go in the package`),
    options: z.array(z.string()).default([]).describe(`Questions: the choices you see, each at most ${ITEM_TEXT_LIMITS.option} characters`),
    recommended: z.string().nullable().default(null).describe("Questions: the option you recommend, copied exactly from options; null for none. On an Auto run a question with a suggested default (this option, or a form whose required fields all have a default) goes on with it at once: suggest only what is right to go on with, and nothing when only a person can decide"),
    user_decides: z.boolean().default(false).describe("Questions: true for a choice only the user may make, such as behaviour the user sees that no source decides. Neither an Auto run nor a flow's Coordinator answers it; recommended is then only your advice. Needs blocking true"),
    steps: z.array(stepInput).default([]).describe("Tasks for a person: what to do, step by step; none with gate approve, whose answers are fixed"),
    form: optionalAnswerForm,
    doc_path: z.string().nullable().default(null).describe("Docs tasks: the note's path in the docs vault"),
  };
}

function describeTool(targets: TaskTarget[]): string {
  const agents = targets.map((target) => `- ${target.type}: ${target.purpose}`);

  return [
    "Hand your work on, to an agent or a person, with a package the receiver reads first. Use it whenever someone else must continue, answer, review or redo what you did.",
    "Receivers:",
    "- person: decisions (item question, with options), access or actions no tool can do (item task, with steps), or a review of your output (intent review, gate approve: the person answers approve or changes).",
    ...agents,
    `A question to a person is short and templated: goal is the question (1-2 sentences, at most ${ITEM_TEXT_LIMITS.question} characters), reason is why it matters (at most ${ITEM_TEXT_LIMITS.why}), options are short (at most ${ITEM_TEXT_LIMITS.option} each) with recommended naming one. Put the background in the package: the person sees it collapsed as Context under the question. A longer question is refused with the field to shorten. Without a form, the options become buttons (a select over six) with the recommended one marked.`,
    "Chain: hand a review to a person, then the next agent with depends_on: [\"new:<n>\"] of that review; it starts only as the gate allows.",
    `For an agent receiver: ${MODEL_ADVICE}`,
    "The receiver waits only for depends_on (what you made in this run) and blocked_by (items from before your run it truly can't start without). Items it should read, such as an open question you mention, go in package.items: they hold nothing.",
    `Example: ${EXAMPLE}`,
  ].join("\n");
}

// An earlier item named in depends_on is never a dependency: a live call is refused for it (earlierItemProblems), and an
// earlier call taken again on resume loses it.
function madeInRun(dependsOn: string[]): string[] {
  return dependsOn.filter((ref) => NEW_TASK.test(ref));
}

// A review with gate approve gets the fixed answers the backend's gate reads; any other person's task brings its own.
function stepsOf(input: Input): CreatedTask["steps"] {
  const hasFixedAnswers = input.gate === "approve" && input.steps.length === 0;

  return hasFixedAnswers ? approvalSteps(`"${input.title}"`) : input.steps;
}

// The fixed answers are preset controls (KI-018): Approve / Request changes, OK / Correct, and a box for each thing to say.
function formOf(input: Input, given: AnswerForm | null): AnswerForm | null {
  const fixed = input.gate === "approve" && input.steps.length === 0;

  return fixed ? approvalForm(stepsOf(input)) : given;
}

function toCreatedTask(input: Input, form: AnswerForm | null): CreatedTask {
  return {
    assignee: input.to === PERSON ? USER : input.to,
    kind: input.item,
    title: input.title,
    goal: input.goal,
    doneWhen: input.done_when,
    outOfScope: input.out_of_scope,
    effort: input.effort,
    reason: input.reason,
    evidence: input.evidence,
    blocking: input.blocking,
    dependsOn: [...madeInRun(input.depends_on), ...input.blocked_by],
    options: input.options,
    recommended: input.recommended,
    userDecides: input.user_decides,
    steps: stepsOf(input),
    form: formOf(input, form),
    docPath: input.doc_path === null ? null : normalizeNotePath(input.doc_path),
    runModel: input.to === PERSON ? null : chosenRunModel(input),
    handoff: { intent: input.intent, gate: input.gate, package: { body: input.package.body, refs: { results: input.package.results, items: input.package.items, notes: input.package.notes } } },
  };
}
