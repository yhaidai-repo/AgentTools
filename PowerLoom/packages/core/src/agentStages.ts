import type { BlockerKind } from "./models/BlockerKind";
import { TASK_ACTIONS } from "./tasks/taskActionList";

// What an agent can be told to wait for (AgentConfig `waitFor`); the validator checks each (user decision 2026-10-01).
export const BLOCKER_KINDS: BlockerKind[] = [
  { key: "humanItems", label: "Questions and human tasks", description: "No open question or human task on the PBI." },
  { key: "linkedDocuments", label: "Linked documents", description: "Every document the PBI links has its content attached, or the user declined it." },
  { key: "drafts", label: "Vault drafts", description: "Every vault draft another agent captured for the PBI that has an open merge task is merged. A draft nobody was asked to merge holds nothing; it shows in the PBI note." },
  { key: "otherAgentTasks", label: "Other agents' tasks", description: "No other agent has an open task on the PBI (e.g. planning waits until all research is done). The tasks of flow executions are ignored." },
];

// A task for any agent that takes its type (user decision 2026-10-13: task types, not agent types); `agent:<id>` pins
// one agent.
export const ANY_AGENT = "agent:*";

// The task types agents take (an agent's `handles`) and the ones agents may create for each other (`canAssign`). `design`
// is the type of tasks from before planning replaced the design agent: the planning agent still takes them, but none is created.
export const AGENT_TASK_TYPES = ["refinement", "research", "planning", "design", "docs", "review", "vault-review", "meeting", "test"];
export const CREATABLE_TASK_TYPES = ["refinement", "research", "planning", "docs", "test"];
// The actions a person creates but agents don't create for each other with create_task: an implement task builds a reviewed plan,
// a review task reviews a pull request, a demonstration task needs its input block, none of which that tool carries. A task
// made without what it needs is blocked with the reason when its agent would start it (the writers' inputProblem).
const PERSON_ONLY_TASK_TYPES = ["implement", "review", "demonstration"];

// The task types the user creates on the Tasks page (user decision 2026-10-14): the actions in TASK_ACTIONS' order that
// PowerLoom's TaskCreation accepts (plan AB: all eight). The vault review and the meeting are system tasks, and so is the fix task of a
// review (review_createFixTask): it needs the review's comments, so the Tasks page doesn't offer it.
export const USER_TASK_TYPES = TASK_ACTIONS.map((action) => action.kind).filter((kind) => CREATABLE_TASK_TYPES.includes(kind) || PERSON_ONLY_TASK_TYPES.includes(kind));

// Who works on an agent task, for display: the pinned agent, or any agent taking its type.
export function workerLabel(assignee: string, kind: string): string {
  return assignee === ANY_AGENT ? `any agent taking ${kind} tasks` : (agentIdOf(assignee) ?? assignee);
}

/** The assignee that pins one agent. */
export function assigneeOfAgent(agentId: string): string {
  return `agent:${agentId}`;
}

export function agentIdOf(assignee: string): string | null {
  return assignee.startsWith("agent:") ? assignee.slice("agent:".length) : null;
}
