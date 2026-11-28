import type { LogRetentionField } from "./LogRetentionField";

// Days each agent log is kept, for the whole PowerLoom (never 0: a log is always deleted in the end).
export type LogRetentionDays = Record<LogRetentionField, number>;
