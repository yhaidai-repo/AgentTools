import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import type { AgentDefinition } from "@agenttools/config";
import type { localItem } from "@powerloom/db";
import { AGENT_DEFAULTS } from "../agentDefaults";
import { DuplicateGuard } from "../DuplicateGuard";
import { READ_CODE_RULES_INTEGRATION } from "../codeRules/readCodeRulesTool";
import type { AgentRunSession } from "../AgentRunSession";
import type { TaskContext } from "../models/TaskContext";
import { noRepos } from "../repos/openRepos";
import { AgentToolset } from "./AgentToolset";
import { dbAnswering } from "./catalog/standIns";

type ItemRow = typeof localItem.$inferSelect;

async function offered(agent: AgentDefinition, docsRoot: string, repoNames: string[]): Promise<{ names: string[]; sources: string[] }> {
  const context = { agent, deps: { docsRoot, vaultRoot: docsRoot, db: dbAnswering([]), captureRules: null }, skills: { tools: [] } } as unknown as TaskContext;
  const task = { id: "DT-1", kind: "planning", vault: "work", pbiId: null, data: null } as unknown as ItemRow;
  const repos = { ...noRepos(), isOn: true, repos: repoNames.map((name) => ({ name, remoteUrl: `https://example.com/${name}.git`, defaultBranch: "main" })) };
  const toolset = await AgentToolset.open(context, { runId: 1 } as unknown as AgentRunSession, task, { repos: repos as never, guard: DuplicateGuard.none(), depth: 1, writers: [] });
  const tools = toolset.tools("first message");

  return { names: tools.map((tool) => tool.name), sources: toolset.offered.filter((tool) => tool.name === "read_code_rules").map((tool) => tool.source) };
}

describe("read_code_rules in a run's tools", () => {
  const planning = AGENT_DEFAULTS.find((agent) => agent.id === "planning")!;

  it("is given to an agent with the grant and listed in the Tools tab under the grant's name", async (t) => {
    const root = await mkdtemp(join(tmpdir(), "code-rules-toolset-"));
    t.after(() => rm(root, { recursive: true, force: true }));

    const { names, sources } = await offered(planning, root, ["Repo"]);

    assert.ok(names.includes("read_code_rules"));
    assert.deepEqual(sources, ["Read code rules"]);
  });

  it("is not given to an agent without the grant", async (t) => {
    const root = await mkdtemp(join(tmpdir(), "code-rules-toolset-"));
    t.after(() => rm(root, { recursive: true, force: true }));

    const without = { ...planning, capabilities: { ...planning.capabilities, integrations: { ...planning.capabilities.integrations, [READ_CODE_RULES_INTEGRATION]: false } } };

    assert.equal((await offered(without, root, ["Repo"])).names.includes("read_code_rules"), false);
  });
});
