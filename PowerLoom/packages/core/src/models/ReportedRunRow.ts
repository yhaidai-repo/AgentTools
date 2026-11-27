import type { AgentRunRow } from "./AgentRunRow";

/** The columns of a run a problem report carries. */
export type ReportedRunRow = Pick<AgentRunRow, "id" | "stage" | "outcome" | "error" | "startedAt" | "endedAt">;
