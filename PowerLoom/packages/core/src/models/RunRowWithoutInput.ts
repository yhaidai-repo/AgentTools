import type { agentRun } from "@powerloom/db";

// A run as the pages list it: every column but its input, which holds the whole context the run started with.
export type RunRowWithoutInput = Omit<typeof agentRun.$inferSelect, "input">;
