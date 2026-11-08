import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { DEFAULT_RUN_CONFIG } from "@powerloom/core";
import { runConfigBlock } from "./runConfigBlock";

describe("runConfigBlock", () => {
  it("tells an agent without a run config to ask for approval and hand off only when the work needs it", () => {
    const block = runConfigBlock(DEFAULT_RUN_CONFIG);

    assert.match(block, /approval: ask\. A person approves/);
    assert.match(block, /must hand off: nothing in particular/);
    assert.match(block, /may create: the task types your Config allows/);
  });

  it("tells an agent in a flow without approval to leave the review alone, and which hand-offs it owes", () => {
    const block = runConfigBlock({ approval: "auto", createTasks: ["implement", "research"], mustHandOff: ["implement"] });

    assert.match(block, /approval: auto\. No review is required/);
    assert.match(block, /must hand off: implement\. Hand off to each one yourself .* blocked until you have\./);
    assert.match(block, /may create: implement, research\./);
  });

  it("tells an agent whose flow node calls nothing that it may create no task type", () => {
    const block = runConfigBlock({ approval: "auto", createTasks: [], mustHandOff: [] });

    assert.match(block, /may create: no task type\. A person can always be asked\./);
  });

  it("lists the task types a run may create", () => {
    assert.match(runConfigBlock({ ...DEFAULT_RUN_CONFIG, createTasks: ["planning", "research"] }), /may create: planning, research\./);
  });
});
