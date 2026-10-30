// A run's (or chat session's) case: its owner, the recording's name, the origins its browser may reach and the values
// the MCP replaces in what it answers (DevHub's redaction values; empty without DevHub).
export interface OpenCaseRequest {
  owner: string;
  case: string;
  runId: number | null;
  allowedOrigins: string[];
  redact: string[];
}
