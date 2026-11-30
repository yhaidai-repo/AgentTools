/** How an action ended: what it refused with, or the execution it made (a re-run). Both null when the person cancelled the window or a continue went through. */
export interface ExecutionActionResult {
  problem: string | null;
  executionId: string | null;
}
