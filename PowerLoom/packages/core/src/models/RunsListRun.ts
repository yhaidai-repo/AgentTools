import type { AgentRunRow } from "./AgentRunRow";

// The columns of a run that the runs list and its read command show.
export type RunsListRun = Pick<AgentRunRow, "id" | "stage" | "pbiId" | "itemId" | "model" | "promptVersion" | "startedAt" | "endedAt" | "outcome" | "error" | "continuesRunId">;
