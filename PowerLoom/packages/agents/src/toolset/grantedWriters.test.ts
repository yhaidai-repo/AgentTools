import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { localItem } from "@powerloom/db";
import { AGENT_DEFAULTS } from "../agentDefaults";
import { AUTOTEST_INTEGRATION } from "../autotest/AutotestWriter";
import { WRITE_REFINEMENT_INTEGRATION } from "../betterRefinement/RefinementWriter";
import type { TaskContext } from "../models/TaskContext";
import { grantedWriters } from "./AgentToolset";

type ItemRow = typeof localItem.$inferSelect;

const refinementOf = (pbiId: number | null) => ({ id: pbiId === null ? "RT-001" : "RT-7-001", kind: "refinement", pbiId }) as ItemRow;

function contextOf(agentId: string): TaskContext {
  return { agent: AGENT_DEFAULTS.find((agent) => agent.id === agentId), deps: {} } as unknown as TaskContext;
}

describe("grantedWriters", () => {
  it("gives Better Refinement its refinement writer on a PBI", () => {
    assert.deepEqual(grantedWriters(contextOf("better-refinement"), refinementOf(7)).map((writer) => writer.integration), [WRITE_REFINEMENT_INTEGRATION]);
  });

  it("gives Better Refinement no writer on a task without a PBI, so write_result is its output", () => {
    assert.deepEqual(grantedWriters(contextOf("better-refinement"), refinementOf(null)), []);
  });

  it("gives Autotest its writer with or without a PBI", () => {
    const test = (pbiId: number | null) => grantedWriters(contextOf("autotest"), { ...refinementOf(pbiId), kind: "test" }).map((writer) => writer.integration);

    assert.deepEqual(test(7), [AUTOTEST_INTEGRATION]);
    assert.deepEqual(test(null), [AUTOTEST_INTEGRATION]);
  });
});
