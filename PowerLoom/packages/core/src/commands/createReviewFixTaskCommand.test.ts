import assert from "node:assert/strict";
import { it } from "node:test";
import type { CommandContext } from "../models/CommandContext";
import type { ReviewFixTask } from "../models/ReviewFixTask";
import { createReviewFixTaskCommand } from "./createReviewFixTaskCommand";

const MADE: ReviewFixTask = { taskId: "XT-7-001", pbiId: 7, branch: "feature/archive", comments: ["RC-6322-001"], workItems: [], skipped: [], leftOut: [], message: "XT-7-001 created on PBI-7." };

// The fix task is made by PowerLoom's API (the note, the branch, one task per review at a time): the command only asks and passes the answer on.
it("review.createFixTask asks PowerLoom's API and passes its answer and its refusal on, touching no database itself", async () => {
  const asked: [string, number][] = [];
  const answers = [{ ok: true, value: MADE }, { ok: false, error: "Pull request 6322 has no open comments to fix." }];
  const context = { powerloom: { createReviewFixTask: async (vault: string, prId: number) => (asked.push([vault, prId]), answers.shift()) } } as unknown as CommandContext;

  assert.deepEqual(await createReviewFixTaskCommand.run(context, { vault: "work", prId: 6322 }), { ok: true, value: MADE });
  assert.deepEqual(await createReviewFixTaskCommand.run(context, { vault: "work", prId: 6322 }), { ok: false, error: "Pull request 6322 has no open comments to fix." });
  assert.deepEqual(asked, [["work", 6322], ["work", 6322]]);
});
