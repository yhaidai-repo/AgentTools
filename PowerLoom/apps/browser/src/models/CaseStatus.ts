// An open case as the service reports it.
export interface CaseStatus {
  owner: string;
  case: string;
  runId: number | null;
  startedAt: string;
  expiresAt: string;
  mcpSessionKnown: boolean;
}
