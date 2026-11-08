import type { BatchOutcome } from "./BatchOutcome";
import type { SqlFailure } from "./SqlFailure";

// The batches of a script run in order: every outcome, or the failure of the batch that stopped it.
export type BatchRun = { ok: true; outcomes: BatchOutcome[] } | SqlFailure;
