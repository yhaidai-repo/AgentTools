import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { PowerLoomDb } from "@powerloom/db";
import { fakePowerLoom } from "../outputs/fakePowerLoom";
import { commitBetterReview } from "./commitBetterReview";

function dbWith(rows: unknown[]): PowerLoomDb {
  return { select: () => ({ from: () => ({ where: async () => rows }) }) } as unknown as PowerLoomDb;
}

describe("commitBetterReview of a review that is closed or gone", () => {
  const run = { context: { pr: { id: 7 } }, draft: { rules: [{ rule: "r" }] } } as never;
  const step = { runId: 5, rootRunId: 5, stepKey: "review" };

  it("is refused before any rule is saved or any step is sent", async () => {
    const { steps, fetcher } = fakePowerLoom();
    const deps = { db: dbWith([{ status: "closed" }]), powerloomUrl: "http://powerloom.test" } as never;

    await assert.rejects(commitBetterReview(deps, { id: "XT-1" } as never, run, step, [], fetcher), /Review 7 is closed; publication refused/);
    assert.equal(steps.length, 0);
  });

  it("is refused when the review no longer exists", async () => {
    const { steps, fetcher } = fakePowerLoom();
    const deps = { db: dbWith([]), powerloomUrl: "http://powerloom.test" } as never;

    await assert.rejects(commitBetterReview(deps, { id: "XT-1" } as never, run, step, [], fetcher), /Review 7 no longer exists/);
    assert.equal(steps.length, 0);
  });
});
