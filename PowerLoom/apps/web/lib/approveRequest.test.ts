import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildApproveRequest, buildReplyRequest, RECORD_ID_PATTERN } from "./approveRequest";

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

describe("buildReplyRequest", () => {
  it("sends the trimmed reply and nothing of the record", () => {
    assert.deepEqual(buildReplyRequest(formOf({ type: "issue", title: "T", reply: "  Thanks.  " })), { reply: "Thanks." });
  });
});

describe("RECORD_ID_PATTERN", () => {
  // As the browser applies an input's pattern: the whole value, with the v flag.
  const pattern = new RegExp(`^(?:${RECORD_ID_PATTERN})$`, "v");

  it("takes a KI, OQ or WWW id only", () => {
    assert.deepEqual(["KI-1", "OQ-007", "WWW-12", " KI-3 "].filter((value) => !pattern.test(value)), []);
    assert.deepEqual(["PR-1", "ki-1", "KI-", "KI-1a", "see KI-1", "KI-1, OQ-2"].filter((value) => pattern.test(value)), []);
  });
});
