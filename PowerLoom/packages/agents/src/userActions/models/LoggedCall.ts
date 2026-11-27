/** What one call of a user action's tool is logged from. */
export interface LoggedCall {
  tool: string;
  startedAt: Date;
  /** The script got the call. */
  hasStarted: boolean;
  hasFailed: boolean;
}
