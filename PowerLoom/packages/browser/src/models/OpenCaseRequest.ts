// POST /cases: the owner's (a run's or a chat session's) recorded case, the origins its browser may reach (the vault's
// Browser integration) and the values the MCP replaces in its answers (DevHub's redaction values; none without DevHub).
export interface OpenCaseRequest {
  owner: string;
  case: string;
  runId: number | null;
  allowedOrigins: string[];
  redact: string[];
}
