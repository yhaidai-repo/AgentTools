/** What the page or card does once an action went through. */
export interface ExecutionActionHandlers {
  /** The execution runs again: show it as it is now. */
  onRerun(): Promise<void>;
  /** The new execution exists: go to it, or show it. */
  onStartedOver(executionId: string): Promise<void>;
  /** The execution was cancelled: show it as it is now (a card; the page has its own Cancel). */
  onCancelled?(): Promise<void>;
}
