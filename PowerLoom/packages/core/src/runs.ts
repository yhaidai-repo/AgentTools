import { agentRun, type PowerLoomDb } from "@powerloom/db";
import { eq } from "drizzle-orm";
import type { RunOutcome } from "./models/RunOutcome";
import type { Stage } from "./models/Stage";

// Stages the worker's own jobs record as runs (the ADO sync, the pull request check): no agent's, so agent run lists and
// counts leave them out.
export const JOB_STAGES: Stage[] = ["sync", "pull-requests"];

// The outcome rules are pure and live apart so the browser bundle can import them without the database driver.
export { NOT_FAILED_OUTCOMES, STOPPED_OUTCOMES, USAGE_LIMIT_OUTCOME, USER_STOP_OUTCOME, isFailedOutcome, isStoppedOutcome } from "./outcomeRules";

export async function startRun(db: PowerLoomDb, stage: Stage): Promise<number> {
  const [row] = await db.insert(agentRun).values({ stage }).returning({ id: agentRun.id });

  return row.id;
}

export async function finishRun(db: PowerLoomDb, runId: number, outcome: RunOutcome, error: string | null): Promise<void> {
  await db.update(agentRun).set({ outcome, error, endedAt: new Date() }).where(eq(agentRun.id, runId));
}
