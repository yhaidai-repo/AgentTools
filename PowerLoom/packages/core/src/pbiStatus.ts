import type { PipelineStatus } from "./models/PipelineStatus";

// A finished or closed PBI waits on nobody (user decision 2026-10-13): its open questions, tasks and findings stay,
// but they need no attention.
const SETTLED_STATUSES: PipelineStatus[] = ["done", "closed"];

export function isSettledPbi(status: PipelineStatus): boolean {
  return SETTLED_STATUSES.includes(status);
}
