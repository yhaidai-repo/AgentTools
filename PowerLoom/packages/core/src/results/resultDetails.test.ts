import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { RESULT_DETAILS_HEADING, blockedSummaryProblem, bodyWithDetails, splitResultBody } from "./resultDetails";

describe("result details (KI-021)", () => {
  it("keeps the summary first and puts the details under one heading", () => {
    const body = bodyWithDetails("Blocked: restore fails.\nRun the restore on the host.", "- log line 1\n- log line 2");

    assert.equal(body, `Blocked: restore fails.\nRun the restore on the host.\n\n${RESULT_DETAILS_HEADING}\n\n- log line 1\n- log line 2`);
    assert.deepEqual(splitResultBody(body), { summary: "Blocked: restore fails.\nRun the restore on the host.", details: "- log line 1\n- log line 2" });
  });

  it("leaves a body without details as it is, and reads it as all summary", () => {
    assert.equal(bodyWithDetails("Done.", undefined), "Done.");
    assert.equal(bodyWithDetails("Done.", "  "), "Done.");
    assert.deepEqual(splitResultBody("Done.\n\nMore."), { summary: "Done.\n\nMore.", details: "" });
  });

  it("refuses a blocked summary that is a page long, naming where the long parts go", () => {
    const long = Array.from({ length: 12 }, (_, line) => `line ${line}`).join("\n");

    assert.match(blockedSummaryProblem(long) ?? "", /Move the logs, the acceptance table and the evidence into details/);
    assert.equal(blockedSummaryProblem("Outcome.\nBlocker line.\nError: MSB3202\nDo this."), null);
  });
});
