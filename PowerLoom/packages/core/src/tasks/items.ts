const OPEN_STATUSES = ["open", "in-progress"];

export function isOpen(item: { status: string }): boolean {
  return OPEN_STATUSES.includes(item.status);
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
