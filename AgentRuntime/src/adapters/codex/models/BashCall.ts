/** What one call of the Bash tool asks. */
export interface BashCall {
  command: string;
  timeoutMs: number;
  background: boolean;
}
