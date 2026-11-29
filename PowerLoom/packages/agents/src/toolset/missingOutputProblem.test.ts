import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { missingOutputProblem } from "./missingOutputProblem";

describe("missingOutputProblem", () => {
  it("names the tool to call first while the settlement says the output is missing", () => {
    assert.equal(missingOutputProblem({ kind: "missing", output: "a test report (write_test_report)" }, "write_test_report"), "Call write_test_report first, then write_result.");
  });

  it("adds the guidance after it when the writer has some", () => {
    assert.equal(missingOutputProblem({ kind: "missing", output: "the fix result" }, "write_fix_result", "It takes every comment."), "Call write_fix_result first, then write_result. It takes every comment.");
  });

  it("is null when the output exists or the settlement is about something else", () => {
    assert.equal(missingOutputProblem(null, "write_test_report"), null);
    assert.equal(missingOutputProblem({ kind: "waits", ids: ["Q-1-001"], reason: "waits" }, "write_test_report"), null);
    assert.equal(missingOutputProblem({ kind: "blocked", reason: "cancelled" }, "write_test_report"), null);
  });
});
