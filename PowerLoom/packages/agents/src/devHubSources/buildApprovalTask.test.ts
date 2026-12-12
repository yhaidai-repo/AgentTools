import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { OutsideAccessContext } from "@powerloom/core";
import { approvalTask, codeSpan } from "./buildApprovalTask";

const CONTEXT: OutsideAccessContext = { vault: "docs", agentId: "coder", runId: 1, owner: "powerloom-run-1", taskId: "XT-1", pbiId: 1 };

describe("codeSpan", () => {
  it("uses a fence one backtick longer than the longest run in the text, padded with spaces", () => {
    assert.equal(codeSpan("a.ts"), "` a.ts `");
    assert.equal(codeSpan("a`b``c"), "``` a`b``c ```");
  });
});

describe("approvalTask", () => {
  it("keeps a file name with a backtick inside its code span", () => {
    const task = approvalTask(CONTEXT, { repo: "api", branch: "b", sha: "a".repeat(40), files: ["x`y.ts"] });

    assert.match(task.steps[0].action, /\n- `` x`y\.ts ``$/);
  });
});
