import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { DEFAULT_RUN_CONFIG, assignableTypes, runConfigOf } from "./runConfig";

describe("runConfigOf", () => {
  it("gives a task without a run config the defaults", () => {
    assert.deepEqual(runConfigOf(null), DEFAULT_RUN_CONFIG);
    assert.deepEqual(runConfigOf({ goal: "x" }), DEFAULT_RUN_CONFIG);
    assert.deepEqual(DEFAULT_RUN_CONFIG, { approval: "ask", createTasks: null, nextStep: "agent" });
  });

  it("fills in what the stored config leaves out", () => {
    assert.deepEqual(runConfigOf({ runConfig: { approval: "auto" } }), { approval: "auto", createTasks: null, nextStep: "agent" });
    assert.deepEqual(runConfigOf({ runConfig: { nextStep: "flow", createTasks: [] } }), { approval: "ask", createTasks: [], nextStep: "flow" });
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

  it("narrows to the types the run names and never adds one the agent can't create", () => {
    assert.deepEqual(assignableTypes({ ...DEFAULT_RUN_CONFIG, createTasks: ["planning", "implement"] }, ["research", "planning"]), ["planning"]);
    assert.deepEqual(assignableTypes({ ...DEFAULT_RUN_CONFIG, createTasks: [] }, ["research", "planning"]), []);
  });
});
