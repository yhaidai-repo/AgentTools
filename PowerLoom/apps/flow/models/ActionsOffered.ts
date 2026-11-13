/** Which of an execution's actions the page offers. */
export interface ActionsOffered {
  rerun: boolean;
  startOver: boolean;
  /** While it runs, on its card (the page has its own Cancel button). */
  cancel: boolean;
}
