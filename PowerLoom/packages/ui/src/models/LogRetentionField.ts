import type { OperationsSettings } from "@powerloom/core";

// The keep periods of the agents' logs: one value for the whole PowerLoom, set in the cleanup card's rows.
export type LogRetentionField = Extract<keyof OperationsSettings, "toolCallRetentionDays" | "dataAccessRetentionDays" | "unattributedRunEventDays" | "deadLetterRetentionDays">;
