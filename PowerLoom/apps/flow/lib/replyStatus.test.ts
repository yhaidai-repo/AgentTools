import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { replyStatus } from "./replyStatus";

describe("replyStatus", () => {
  it("names a running session as running", () => {
    assert.deepEqual(replyStatus("running"), { tone: "running", label: "Running" });
  });

  it("names a session held by a usage limit as waiting", () => {
    assert.deepEqual(replyStatus("rate-limited"), { tone: "open", label: "Waiting" });
  });

  it("names a failed outcome as failed", () => {
    assert.deepEqual(replyStatus("timeout"), { tone: "failed", label: "Failed" });
  });

  it("names a finished session as answered", () => {
    assert.deepEqual(replyStatus("success"), { tone: "done", label: "Answered" });
  });
});
