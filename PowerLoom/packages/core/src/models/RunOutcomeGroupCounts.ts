import type { RunOutcomeGroup } from "./RunOutcomeGroup";

// The pills' counts: every run of the list's filters, and how many of them are in each outcome group.
export type RunOutcomeGroupCounts = Record<RunOutcomeGroup, number> & { all: number };
