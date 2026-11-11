/** What the page or card does once an action went through. */
export interface ExecutionActionHandlers {
  /** The execution runs again: show it as it is now. */
  onRerun(): Promise<void>;
  /** The new execution exists: go to it, or show it. */
  onStartedOver(executionId: string): Promise<void>;
}
