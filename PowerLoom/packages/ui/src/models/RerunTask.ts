import type { Outcome } from "@powerloom/core";

// The app's way to reopen one task (its own command runner around core's rerunTaskCommand).
export type RerunTask = (adoId: number | null, itemId: string) => Promise<Outcome<unknown>>;
