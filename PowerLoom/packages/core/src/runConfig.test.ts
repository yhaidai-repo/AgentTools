import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { DEFAULT_RUN_CONFIG, assignableTypes, runConfigOf } from "./runConfig";

describe("runConfigOf", () => {
  it("gives a task without a run config the defaults", () => {
    assert.deepEqual(runConfigOf(null), DEFAULT_RUN_CONFIG);
    assert.deepEqual(runConfigOf({ goal: "x" }), DEFAULT_RUN_CONFIG);
    assert.deepEqual(DEFAULT_RUN_CONFIG, { approval: "ask", createTasks: null, mustHandOff: [] });
  });

  it("fills in what the stored config leaves out", () => {
    assert.deepEqual(runConfigOf({ runConfig: { approval: "auto" } }), { approval: "auto", createTasks: null, mustHandOff: [] });
    assert.deepEqual(runConfigOf({ runConfig: { mustHandOff: ["implement"], createTasks: ["implement"] } }), { approval: "ask", createTasks: ["implement"], mustHandOff: ["implement"] });
    assert.deepEqual(runConfigOf({ runConfig: { nextStep: "flow" } }), DEFAULT_RUN_CONFIG);
  });

  it("reads the loop a flow task records, and none when it is left out or unreadable", () => {
    assert.deepEqual(runConfigOf({ runConfig: { approval: "auto", loop: { round: 2, max: 3, decider: true } } }).loop, { round: 2, max: 3, decider: true });
    assert.equal("loop" in runConfigOf({ runConfig: { approval: "auto" } }), false);
    assert.deepEqual(runConfigOf({ runConfig: { loop: { round: 0, max: 3, decider: true } } }), DEFAULT_RUN_CONFIG);
  });

  it("falls back to the defaults for a config it can't read", () => {
    assert.deepEqual(runConfigOf({ runConfig: { approval: "never" } }), DEFAULT_RUN_CONFIG);
    assert.deepEqual(runConfigOf({ runConfig: "auto" }), DEFAULT_RUN_CONFIG);
  });
});

describe("assignableTypes", () => {
  it("leaves the agent's own types when the run names none", () => {
    assert.deepEqual(assignableTypes(DEFAULT_RUN_CONFIG, ["research", "planning"]), ["research", "planning"]);
  });

  it("replaces the agent's own types with the ones the run names, beyond what the agent can create", () => {
    assert.deepEqual(assignableTypes({ ...DEFAULT_RUN_CONFIG, createTasks: ["planning", "implement"] }, ["research", "planning"]), ["planning", "implement"]);
    assert.deepEqual(assignableTypes({ ...DEFAULT_RUN_CONFIG, createTasks: [] }, ["research", "planning"]), []);
  });
});
