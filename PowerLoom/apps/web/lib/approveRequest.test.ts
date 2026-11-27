import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildApproveRequest } from "./approveRequest";

function formOf(fields: Record<string, string>): FormData {
  const form = new FormData();

  for (const [name, value] of Object.entries(fields)) {
    form.set(name, value);
  }

  return form;
}

describe("buildApproveRequest", () => {
  it("keeps the question's default and options one per line and drops other types' fields", () => {
    const request = buildApproveRequest(formOf({ type: "question", title: " Why? ", text: "Body", default: "A\n\n B ", options: "A\nB\nC", fault: "Human", duplicateOf: "X" }), true);

    assert.deepEqual(request.record, { type: "question", title: "Why?", text: "Body", default: ["A", "B"], options: ["A", "B", "C"] });
  });

  it("sends the www fields and the reply", () => {
    const request = buildApproveRequest(formOf({ type: "www", title: "T", text: "B", fault: "Agent", planned: "p", happened: "h", reply: " Thanks " }), true);

    assert.deepEqual(request.record, { type: "www", title: "T", text: "B", fault: "Agent", planned: "p", happened: "h" });
    assert.equal(request.reply, "Thanks");
  });

  it("leaves the reply out when approving without one, and a blank reply is null", () => {
    assert.equal(buildApproveRequest(formOf({ type: "issue", reply: "Hello" }), false).reply, null);
    assert.equal(buildApproveRequest(formOf({ type: "issue", reply: "  " }), true).reply, null);
  });

  it("sends duplicateOf for a duplicate and treats an unknown type as none", () => {
    assert.deepEqual(buildApproveRequest(formOf({ type: "duplicate", duplicateOf: "PR-1" }), true).record, { type: "duplicate", title: "", text: "", duplicateOf: "PR-1" });
    assert.equal(buildApproveRequest(formOf({ type: "bogus" }), true).record?.type, "none");
  });
});
