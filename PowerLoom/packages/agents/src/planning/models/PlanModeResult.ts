import type { PlanMode } from "@powerloom/db";

// The mode a plan_mode or write_plan call leaves the draft with (none while plan_mode was never called), or why it can't.
export type PlanModeResult =
  | { ok: true; mode: PlanMode | undefined }
  | { ok: false; problem: string };
