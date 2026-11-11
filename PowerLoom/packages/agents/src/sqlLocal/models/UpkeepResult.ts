// What keeping a registered Local SQL connection true to its server did.
export interface UpkeepResult {
  /** What was done, for the answer; empty when nothing needed doing. */
  text: string;
  failed: boolean;
}
