import type { AgentRunRow } from "./AgentRunRow";

/** The columns of a run a problem report carries; `itemId` is the task it worked on. */
export type ReportedRunRow = Pick<AgentRunRow, "id" | "stage" | "outcome" | "error" | "startedAt" | "endedAt" | "itemId">;
