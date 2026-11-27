import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { ToolDefinition } from "@agenttools/runtime";
import type { localItem } from "@powerloom/db";
import { AGENT_DEFAULTS } from "../agentDefaults";
import { DuplicateGuard } from "../DuplicateGuard";
import type { TaskContext } from "../models/TaskContext";
import { noRepos } from "../repos/openRepos";
import { AgentToolset } from "./AgentToolset";

type ItemRow = typeof localItem.$inferSelect;

const ESTIMATE = { human_hours: 3, agent_hours: 1, basis: "two files and one test" };
const RESULT = { status: "complete", body: "Refined.", evidence: [] };

function toolsetOf(agentId: string, kind: string, pbiId: number | null): AgentToolset {
  const agent = AGENT_DEFAULTS.find((definition) => definition.id === agentId)!;
  const context = { agent, deps: { ado: null, docsVaultName: "demo", vaultRoot: "D:/vault/backlog", docsRoot: "D:/vault/docs", db: {}, outside: {}, skillFolders: async () => [] }, skills: { skills: [] } } as unknown as TaskContext;
  const task = { id: "RT-001", kind, pbiId, vault: "demo", data: {} } as ItemRow;
  const input = { repos: noRepos(), writers: [], depth: 1 };

  return Reflect.construct(AgentToolset, [context, { runId: 1, spentUsd: 0 }, task, input, null, DuplicateGuard.none(), { depth: 1 }]) as AgentToolset;
}

function toolOf(toolset: AgentToolset, name: string): ToolDefinition<any> {
  return toolset.tools("S0").find((tool) => tool.name === name)!;
}

describe("record_estimate on a refinement of a task without a PBI", () => {
  it("is offered to Better Refinement", () => {
    const names = toolsetOf("better-refinement", "refinement", null).tools("S0").map((tool) => tool.name);

    assert.ok(names.includes("record_estimate"));
  });

  it("is required before write_result", async () => {
    const toolset = toolsetOf("better-refinement", "refinement", null);
    const writeResult = toolOf(toolset, "write_result");
    const recordEstimate = toolOf(toolset, "record_estimate");

    const refused = await writeResult.handler(RESULT);

    assert.equal(refused.isError, true);
    assert.match(refused.text, /record the estimate first .* then call write_result again/);
    assert.equal(toolset.result.isWritten, false);

    await recordEstimate.handler(ESTIMATE);
    const accepted = await writeResult.handler(RESULT);

    assert.equal(accepted.isError, undefined);
    assert.equal(toolset.result.isWritten, true);
  });
});

describe("write_result without the estimate rule", () => {
  it("does not wait for the estimate on a refinement of a PBI", async () => {
    const toolset = toolsetOf("better-refinement", "refinement", 36756);

    const result = await toolOf(toolset, "write_result").handler(RESULT);

    assert.equal(result.isError, undefined);
    assert.equal(toolset.result.isWritten, true);
  });

  it("does not wait for the estimate on another task kind", async () => {
    const toolset = toolsetOf("better-refinement", "research", null);

    const result = await toolOf(toolset, "write_result").handler(RESULT);

    assert.equal(result.isError, undefined);
    assert.equal(toolset.result.isWritten, true);
  });

  it("does not wait for it from an agent that isn't granted the estimate", async () => {
    const toolset = toolsetOf("better-research", "refinement", null);

    const result = await toolOf(toolset, "write_result").handler(RESULT);

    assert.equal(result.isError, undefined);
    assert.equal(toolset.result.isWritten, true);
  });
});
