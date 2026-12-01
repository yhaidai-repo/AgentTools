import { agentIdOf } from "../agentStages";

export const OPEN_STATUSES = ["open", "in-progress"];

// Open questions, human tasks and findings (user decision 2026-10-05), and every agent task whatever its status (user
// decision 2026-10-16); the item's status doesn't change.
const CHAT_KINDS = ["question", "human", "finding"];

export function isOpen(item: { status: string }): boolean {
  return OPEN_STATUSES.includes(item.status);
}

// Whether "Continue with <agent>" shows for the item, in Management and Flow.
export function canContinueInChat(item: { assignee: string; kind: string; status: string }): boolean {
  if (agentIdOf(item.assignee) !== null) {
    return true;
  }

  return CHAT_KINDS.includes(item.kind) && isOpen(item);
}

// A task takes files while it is still to do: also when blocked, so its files are there when it is run again. The API's
// task attachments endpoint holds the same rule.
export function takesFiles(item: { status: string }): boolean {
  return isOpen(item) || item.status === "blocked";
}

// What runs produce (research results, test reports): shown with their task, never as tasks.
export const RESULT_KINDS: ("research-result" | "test-report" | "demonstration-result")[] = ["research-result", "test-report", "demonstration-result"];

export function isResultKind(kind: string): boolean {
  return (RESULT_KINDS as string[]).includes(kind);
}
