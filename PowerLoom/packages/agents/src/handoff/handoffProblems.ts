import { questionTextProblems } from "@powerloom/core";
import { PERSON } from "../taskCreation/taskTargets";
import type { HandoffRequest } from "./models/HandoffRequest";
import { settledProblems } from "./settledSection";

const RUN_REF = /^RUN-\d+$/;
const ITEM_ID = /^(TASK-)?[A-Z]{1,3}-\d+(-\d+)?$/;
const EARLIER_ITEM_ID = /^[A-Z]{1,3}-\d+(-\d+)?$/;
const NEW_TASK = /^new:(\d+)$/;
const HAND_OFF_ADVICE = "Shorten it: keep the point and move the background into the package.";

// What only a hand-off can get wrong; the task fields are checked as task_create checks them. A gate is a person's
// decision, so only a person's item carries one, and approve has fixed answers the backend reads.
export function handoffProblems(request: HandoffRequest, createdInRun: number): string[] {
  return [...gateProblems(request), reviewProblem(request), formProblem(request), userDecidesProblem(request), ...questionProblems(request), ...settledProblems(request.package.body), ...refProblems(request, createdInRun), ...blockedByProblems(request)].filter((problem): problem is string => problem !== null);
}

function userDecidesProblem(request: HandoffRequest): string | null {
  if (!request.user_decides) {
    return null;
  }

  if (!isPersonQuestion(request)) {
    return "user_decides is for a question to a person: to person, item question";
  }

  if (hasPresetAnswer(request.form)) {
    return "a choice only the user makes has no preset: remove the form defaults and give your advice in recommended or the package";
  }

  // A non-blocking question holds no later agent, so the work would be built without the user's choice.
  return request.blocking ? null : "a user_decides question needs blocking true: the work waits for the user's choice";
}

function hasPresetAnswer(form: unknown): boolean {
  const fields = (form as { fields?: unknown } | null | undefined)?.fields;

  return Array.isArray(fields) && fields.some((field) => (field as { default?: unknown } | null)?.default != null);
}

function isPersonQuestion(request: HandoffRequest): boolean {
  return request.to === PERSON && request.item === "question";
}

// A question for a person is short and templated like create_question's: the goal is the question and the reason is why it
// matters; the background goes in the package, which the person sees apart from them.
function questionProblems(request: HandoffRequest): string[] {
  return isPersonQuestion(request) ? questionTextProblems({ question: request.goal, why: request.reason, options: request.options, recommended: request.recommended }, HAND_OFF_ADVICE).map(inHandOff) : [];
}

function inHandOff(problem: string): string {
  return problem.replace(/^question /, "goal (the question) ").replace(/^why /, "reason (why it matters) ");
}

function gateProblems(request: HandoffRequest): (string | null)[] {
  if (request.gate === "approve") {
    return [approveTargetProblem(request), request.steps.length > 0 ? "gate approve has fixed answers (approve | changes, ok | corrections): leave steps empty" : null];
  }

  return [request.gate === "answer" && request.to !== PERSON ? "gate answer is for a person's question or task" : null];
}

function approveTargetProblem(request: HandoffRequest): string | null {
  const isPersonReview = request.to === PERSON && request.item === "task" && request.intent === "review";

  return isPersonReview ? null : "gate approve needs to: person, item: task, intent: review";
}

// A form is the way a person answers; a review with gate approve keeps its fixed answers.
function formProblem(request: HandoffRequest): string | null {
  if (!request.form) {
    return null;
  }

  if (request.to !== PERSON) {
    return "a form is for a person's task or question, not for an agent";
  }

  return request.gate === "approve" ? "gate approve has fixed answers: leave the form out" : null;
}

function reviewProblem(request: HandoffRequest): string | null {
  return request.intent === "review" && request.to !== PERSON ? "a review goes to a person; hand an agent continue, ask or return" : null;
}

function refProblems(request: HandoffRequest, createdInRun: number): string[] {
  const results = request.package.results.filter((ref) => !RUN_REF.test(ref)).map((ref) => `package result "${ref}" is not RUN-<id>`);
  const items = request.package.items.filter((ref) => !isKnownItem(ref, createdInRun)).map((ref) => `package item "${ref}" is neither an item id nor new:<n> of a task you created earlier in this run`);

  return [...results, ...items];
}

function isKnownItem(ref: string, createdInRun: number): boolean {
  const created = NEW_TASK.exec(ref);

  return created ? Number(created[1]) >= 1 && Number(created[1]) <= createdInRun : ITEM_ID.test(ref);
}

// A hand-off waits only for what the run made (depends_on, new:<n>) and for the earlier items the agent names as blockers
// (blocked_by): an existing item it merely names in depends_on would hold the receiver for something it never needed (a
// team's open question). Only a live call is refused; an earlier call taken again on resume drops the id instead.
export function earlierItemProblems(request: HandoffRequest): string[] {
  return request.depends_on
    .filter((ref) => !NEW_TASK.test(ref))
    .map((ref) => `depends_on "${ref}" existed before your run: name it in package.items for the receiver to read, or in blocked_by only if the receiver can't start until it closes`);
}

function blockedByProblems(request: HandoffRequest): string[] {
  return request.blocked_by
    .filter((ref) => !EARLIER_ITEM_ID.test(ref))
    .map((ref) => `blocked_by "${ref}" is not the id of an existing item: a task or hand-off you made in this run goes in depends_on as new:<n>`);
}
