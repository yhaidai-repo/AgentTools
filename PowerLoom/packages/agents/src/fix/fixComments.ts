import { workItemNumberOf } from "@powerloom/core";
import { reviewComment, type PowerLoomDb } from "@powerloom/db";
import { and, eq, inArray } from "drizzle-orm";
import type { FixComment } from "./models/FixComment";

// The task's comments as the review has them now (the note carries only their ids), with their status: one may have been withdrawn or fixed since.
// A comment the review no longer has is not returned.
export async function loadFixComments(db: PowerLoomDb, prId: number, entryIds: string[]): Promise<FixComment[]> {
  const ids = entryIds.filter((id) => workItemNumberOf(id) === null);

  if (ids.length === 0) {
    return [];
  }

  return db
    .select({ id: reviewComment.id, status: reviewComment.status, filePath: reviewComment.filePath, startLine: reviewComment.startLine, endLine: reviewComment.endLine, severity: reviewComment.severity, bodyMd: reviewComment.bodyMd, answerMd: reviewComment.answerMd })
    .from(reviewComment)
    .where(and(eq(reviewComment.prId, prId), inArray(reviewComment.id, ids)));
}
