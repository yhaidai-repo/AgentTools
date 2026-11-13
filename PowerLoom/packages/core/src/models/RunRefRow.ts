import type { agentRun, ResultEvidence } from "@powerloom/db";

// A run with the result it wrote (null columns when it wrote none), as RUN-<n> reads it in one query.
export interface RunRefRow {
  runId: number;
  agent: string;
  taskId: string | null;
  pbiId: number | null;
  outcome: typeof agentRun.$inferSelect["outcome"];
  error: string | null;
  startedAt: Date;
  endedAt: Date | null;
  resultStatus: string | null;
  resultBody: string | null;
  resultData: object | null;
  resultEvidence: ResultEvidence[] | null;
  resultCreatedAt: Date | null;
}
