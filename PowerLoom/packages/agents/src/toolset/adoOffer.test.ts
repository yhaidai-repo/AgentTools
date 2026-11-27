import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { localItem } from "@powerloom/db";
import { AGENT_DEFAULTS } from "../agentDefaults";
import { ADO_INTEGRATION } from "../ado/adoTools";
import { DuplicateGuard } from "../DuplicateGuard";
import type { TaskContext } from "../models/TaskContext";
import { noRepos } from "../repos/openRepos";
import { AgentToolset } from "./AgentToolset";

type ItemRow = typeof localItem.$inferSelect;

const ADO_TOOLS = ["read_work_item", "query_work_items", "list_pull_requests", "read_pull_request", "read_pr_threads", "read_test_cases"];

function toolNamesOf(agentId: string, ado: unknown, pbiId: number | null): string[] {
  const agent = AGENT_DEFAULTS.find((definition) => definition.id === agentId)!;
  const context = { agent, deps: { ado, docsVaultName: "demo", vaultRoot: "D:/vault/backlog", docsRoot: "D:/vault/docs", db: {}, outside: {}, skillFolders: async () => [] }, skills: { skills: [] } } as unknown as TaskContext;
  const task = { id: "TT-001", kind: "test", pbiId, vault: "demo", data: {} } as ItemRow;
  const input = { repos: noRepos(), writers: [], depth: 1 };
  const toolset = Reflect.construct(AgentToolset, [context, { runId: 1 }, task, input, null, DuplicateGuard.none(), { depth: 1 }]) as AgentToolset;

  return toolset.tools("S0").map((tool) => tool.name);
}

describe("Azure DevOps tools in a run", () => {
  it("are granted to Autotest by its Config", () => {
    assert.equal(AGENT_DEFAULTS.find((agent) => agent.id === "autotest")!.capabilities.integrations?.[ADO_INTEGRATION], true);
  });

  it("are offered only while the vault's Azure DevOps is active", () => {
    const active = { client: {}, orgUrl: "https://dev.azure.com/org" };

    assert.deepEqual(toolNamesOf("autotest", active, 7).filter((name) => ADO_TOOLS.includes(name)), ADO_TOOLS);
    assert.deepEqual(toolNamesOf("autotest", null, 7).filter((name) => ADO_TOOLS.includes(name)), []);
  });

  it("are not offered to a run on a task without a PBI and without Azure DevOps", () => {
    assert.deepEqual(toolNamesOf("autotest", null, null).filter((name) => ADO_TOOLS.includes(name)), []);
    assert.deepEqual(toolNamesOf("better-refinement", null, null).filter((name) => ADO_TOOLS.includes(name)), []);
  });
});
