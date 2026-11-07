import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { DEFAULT_RUN_CONFIG } from "@powerloom/core";
import { runConfigBlock } from "./runConfigBlock";

describe("runConfigBlock", () => {
  it("tells an agent without a run config to ask for approval and create the next task itself", () => {
    const block = runConfigBlock(DEFAULT_RUN_CONFIG);

    assert.match(block, /approval: ask\. A person approves/);
    assert.match(block, /next step: you create the next task/);
    assert.match(block, /may create: the task types your Config allows/);
  });

  it("tells an agent in a flow without approval to leave the review and the next task alone", () => {
    const block = runConfigBlock({ approval: "auto", createTasks: [], nextStep: "flow" });

    assert.match(block, /approval: auto\. No review is required/);
    assert.match(block, /next step: something else creates the next task/);
    assert.match(block, /may create: no task type\. A person can always be asked\./);
  });

  it("lists the task types a run may create", () => {
    assert.match(runConfigBlock({ ...DEFAULT_RUN_CONFIG, createTasks: ["planning", "research"] }), /may create: planning, research\./);
  });
});
