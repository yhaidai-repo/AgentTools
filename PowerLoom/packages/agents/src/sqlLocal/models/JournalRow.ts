// A data access log row as the journal shows it.
export interface JournalRow {
  startedAt: Date;
  agentId: string;
  runId: number | null;
  tool: string;
  outcome: string;
  rows: number | null;
  request: string;
}
