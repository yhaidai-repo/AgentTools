/** How an action ended: what it refused with, or the execution it made (a start over). Both null when the person cancelled the window or a re-run went through. */
export interface ExecutionActionResult {
  problem: string | null;
  executionId: string | null;
}
