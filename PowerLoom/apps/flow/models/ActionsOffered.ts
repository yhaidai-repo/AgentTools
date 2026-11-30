/** Which of an execution's actions the page offers. */
export interface ActionsOffered {
  /** Continue. */
  rerun: boolean;
  /** Re-run. */
  startOver: boolean;
  /** While it runs, on its card (the page has its own Cancel button). */
  cancel: boolean;
}
