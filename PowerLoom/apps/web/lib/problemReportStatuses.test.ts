import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { canApprove, canDismiss, canSendReply, orderReports, statusOf, type ReceivedReportSummary } from "./problemReportStatuses";

function report(reference: string, status: string, receivedAt: string): ReceivedReportSummary {
  return { id: reference, reference, sender: "a@b.c", title: reference, status, receivedAt };
}

function replyState(status: string, settled: { repliedAt?: string; replySkippedAt?: string } = {}) {
  return { status, repliedAt: null, replySkippedAt: null, ...settled };
}

describe("orderReports", () => {
  it("puts proposed and received reports first, the newest first in each group", () => {
    const ordered = orderReports([
      report("PR-1", "approved", "2026-11-28T10:00:00Z"),
      report("PR-2", "received", "2026-11-26T10:00:00Z"),
      report("PR-3", "proposed", "2026-11-27T10:00:00Z"),
      report("PR-4", "dismissed", "2026-11-25T10:00:00Z"),
    ]);

    assert.deepEqual(ordered.map((entry) => entry.reference), ["PR-3", "PR-2", "PR-1", "PR-4"]);
  });
});

describe("statusOf", () => {
  it("accepts a known status only", () => {
    assert.equal(statusOf("proposed"), "proposed");
    assert.equal(statusOf("nonsense"), undefined);
    assert.equal(statusOf(undefined), undefined);
  });
});

describe("buttons by status", () => {
  it("approves only received and proposed reports and dismisses all but settled ones", () => {
    assert.equal(canApprove("proposed"), true);
    assert.equal(canApprove("received"), true);
    assert.equal(canApprove("refused"), false);
    assert.equal(canApprove("approved"), false);
    assert.equal(canDismiss(replyState("refused")), true);
    assert.equal(canDismiss(replyState("dismissed")), false);
    assert.equal(canApprove("approving"), false);
    assert.equal(canDismiss(replyState("approving")), false);
  });

  it("dismisses an approved report only while its reply never went out", () => {
    assert.equal(canDismiss(replyState("approved")), true);
    assert.equal(canDismiss(replyState("approved", { repliedAt: "2026-11-28T10:00:00Z" })), false);
    assert.equal(canDismiss(replyState("approved", { replySkippedAt: "2026-11-28T10:00:00Z" })), false);
  });

  it("sends a reply only for an approved report whose reply was meant and never went out", () => {
    assert.equal(canSendReply(replyState("approved")), true);
    assert.equal(canSendReply(replyState("approved", { repliedAt: "2026-11-28T10:00:00Z" })), false);
    assert.equal(canSendReply(replyState("approved", { replySkippedAt: "2026-11-28T10:00:00Z" })), false);
    assert.equal(canSendReply(replyState("proposed")), false);
    assert.equal(canSendReply(replyState("approving")), false);
  });
});
