/** Continue (rerun), Re-run (startOver) and Cancel of one execution, as a page or card uses them. */
export interface ExecutionActions {
  /** An action is under way. */
  busy: boolean;
  /** Why the last action was refused, as the API worded it; null while none was. */
  problem: string | null;
  rerun(): Promise<void>;
  startOver(): Promise<void>;
  cancel(): Promise<void>;
}
