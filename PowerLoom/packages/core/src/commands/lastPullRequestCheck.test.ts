import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { CommandContext } from "../models/CommandContext";
import { describeLastPullRequestCheck, readLastPullRequestCheck, type PullRequestCheckRun } from "./lastPullRequestCheck";
import { queueReviewCommand } from "./queueReviewCommand";

const failed: PullRequestCheckRun = { outcome: "failed", startedAt: new Date("2026-11-20T10:00:00Z"), endedAt: new Date("2026-11-20T10:00:05Z"), error: "Azure DevOps is unreachable after 4 attempt(s): no route to host" };

describe("last pull request check", () => {
  it("names a failure with its error and where the details are", () => {
    const text = describeLastPullRequestCheck(failed);

    assert.match(text, /Azure DevOps check FAILED at 2026-11-20T10:00:05\.000Z/);
    assert.match(text, /unreachable after 4 attempt\(s\)/);
    assert.match(text, /logs_read/);
  });

  it("reports a good check by its outcome and time, and a missing one as none on record", () => {
    assert.match(describeLastPullRequestCheck({ ...failed, outcome: "success", error: null }), /check succeeded at 2026-11-20T10:00:05/);
    assert.equal(describeLastPullRequestCheck(null), "No earlier Azure DevOps check on record.");
  });

  it("words a run that did nothing, and never prints an outcome it has no wording for as a finished check", () => {
    assert.match(describeLastPullRequestCheck({ ...failed, outcome: "no-op", error: null }), /did nothing \(Azure DevOps isn't set up/);
    assert.match(describeLastPullRequestCheck({ ...failed, outcome: "timeout", error: null }), /ended timeout at/);
  });

  it("reads the newest run of the pull request check", async () => {
    assert.deepEqual(await readLastPullRequestCheck(selecting([failed]), "v"), failed);
    assert.equal(await readLastPullRequestCheck(selecting([]), "v"), null);
  });
});

describe("review_queue note", () => {
  it("passes on what the head check said", async () => {
    const context = {
      agents: { list: async () => [] },
      powerloom: { queueReview: async () => ({ ok: true, value: { taskId: "CR-17-001", note: "ADO unreachable (x); queued on abc from the last sync at t." } }) },
    } as unknown as CommandContext;

    const result = await queueReviewCommand.run(context, { prId: 17 });

    assert.ok(result.ok);
    assert.match(result.value.message, /CR-17-001 queued;.* ADO unreachable \(x\); queued on abc/);
  });
});

function selecting(rows: PullRequestCheckRun[]): CommandContext["db"] {
  const chain: Record<string, unknown> = {};

  for (const step of ["select", "from", "where", "orderBy"]) {
    chain[step] = () => chain;
  }

  chain.limit = async () => rows;

  return chain as unknown as CommandContext["db"];
}
