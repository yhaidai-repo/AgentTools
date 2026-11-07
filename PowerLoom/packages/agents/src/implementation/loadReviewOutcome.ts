import { dependsOnOf, loadHandoffsInto, planningOf, runConfigOf, type HandoffView } from "@powerloom/core";
import { planningSnapshot, type PowerLoomDb, type localItem } from "@powerloom/db";
import { desc } from "drizzle-orm";
import type { WorkTarget } from "../work/models/WorkTarget";
import { workContentHash, workOwner, workSubject } from "../work/workTarget";
import type { ReviewFacts } from "./models/ReviewFacts";
import type { ReviewOutcome } from "./models/ReviewOutcome";
import { decideReviewOutcome } from "./reviewOutcome";

type ItemRow = typeof localItem.$inferSelect;

// The outcome of the plan review the task waits for, against the work's latest plan and its content now.
export async function loadReviewOutcome(db: PowerLoomDb, task: ItemRow, target: WorkTarget): Promise<ReviewOutcome> {
  return decideReviewOutcome(await reviewFacts(db, task, target));
}

async function reviewFacts(db: PowerLoomDb, task: ItemRow, target: WorkTarget): Promise<ReviewFacts> {
  const handoffs = await loadHandoffsInto(db, dependsOnOf(task.data));
  const [plan] = await db.select({ version: planningSnapshot.version, contentHash: planningSnapshot.pbiContentHash })
    .from(planningSnapshot).where(planningOf(workOwner(target))).orderBy(desc(planningSnapshot.version)).limit(1);

  return { subject: workSubject(target), reviews: handoffs.filter(isPlanReview), plan: plan ?? null, contentHash: workContentHash(target), approval: runConfigOf(task.data).approval };
}

function isPlanReview(handoff: HandoffView): boolean {
  return handoff.intent === "review" && handoff.gate === "approve";
}
