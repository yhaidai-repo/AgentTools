import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { AgentToolset } from "./AgentToolset";
import { DuplicateGuard } from "../DuplicateGuard";
import type { RunWriter } from "./models/RunWriter";

const REFUSAL = "Call write_x first, then write_result.";
const task = { id: "AT-7-001", pbiId: 7, vault: "demo", data: {}, title: "Synthetic" } as any;
const context = { deps: { db: {}, docsVaultName: "demo", powerloomUrl: "http://powerloom.test" }, agent: { id: "synthetic", label: "Synthetic", budgets: {}, capabilities: { integrations: {} } } } as any;
const writerMissingItsOutput: RunWriter = { integration: "writeX", tools: () => [], commit: async () => [], completionProblem: () => REFUSAL };

function toolsetOf(createdTasks: unknown[]): { completionProblem(): string | null } {
  const input = { repos: { repos: [] }, writers: [writerMissingItsOutput], tasks: createdTasks };

  return Reflect.construct(AgentToolset, [context, { runId: 1 }, task, input, null, DuplicateGuard.none(), { depth: 1 }]) as unknown as { completionProblem(): string | null };
}

describe("the toolset's refusal of write_result complete for a missing output", () => {
  it("is what the writers say while the run settles as done or held", () => {
    assert.equal(toolsetOf([]).completionProblem(), REFUSAL);
    assert.equal(toolsetOf([{ title: "Next step", handoff: { intent: "continue" } }]).completionProblem(), REFUSAL);
  });

  it("is left out when the run asked something, which settles it as a wait whatever its writers lack", () => {
    assert.equal(toolsetOf([{ title: "A question", handoff: { intent: "ask" } }]).completionProblem(), null);
  });
});
