import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { AgentDefinition } from "@agenttools/config";
import type { localItem } from "@powerloom/db";
import { AGENT_DEFAULTS } from "../agentDefaults";
import { ADO_INTEGRATION } from "../ado/adoTools";
import { DuplicateGuard } from "../DuplicateGuard";
import { GITHUB_READ_INTEGRATION } from "../github/githubReadTools";
import { GITHUB_WRITE_INTEGRATION } from "../github/githubWriteTools";
import type { TaskContext } from "../models/TaskContext";
import { noRepos } from "../repos/openRepos";
import { AgentToolset } from "./AgentToolset";

type ItemRow = typeof localItem.$inferSelect;

const ADO_TOOLS = ["read_work_item", "query_work_items", "list_pull_requests", "read_pull_request", "read_pr_threads", "read_test_cases"];
const GITHUB_TOOLS = ["github_pull_requests", "github_pull_request", "github_issues", "github_issue", "github_checks", "github_start_branch", "github_write_file", "github_commit", "github_push", "github_open_pull_request"];

// An agent with every Azure DevOps and GitHub switch on in its Config, so only the vault's integration decides.
function agentWithEverySwitch(): AgentDefinition {
  const agent = AGENT_DEFAULTS.find((definition) => definition.id === "autotest")!;
  const switches = { [ADO_INTEGRATION]: true, [GITHUB_READ_INTEGRATION]: true, [GITHUB_WRITE_INTEGRATION]: true };

  return { ...agent, capabilities: { ...agent.capabilities, integrations: { ...agent.capabilities.integrations, ...switches } } };
}

function toolNamesOf(integrations: { ado: unknown; github: unknown }): string[] {
  const deps = { ...integrations, docsVaultName: "demo", vaultRoot: "D:/vault/backlog", docsRoot: "D:/vault/docs", db: {}, outside: {}, repoCache: {}, skillFolders: async () => [] };
  const context = { agent: agentWithEverySwitch(), deps, skills: { skills: [] } } as unknown as TaskContext;
  const task = { id: "TT-001", kind: "test", pbiId: 7, vault: "demo", data: {} } as ItemRow;
  const input = { repos: noRepos(), writers: [], depth: 1 };
  const toolset = Reflect.construct(AgentToolset, [context, { runId: 1 }, task, input, null, DuplicateGuard.none(), { depth: 1 }]) as AgentToolset;

  return toolset.tools("S0").map((tool) => tool.name);
}

function offered(names: string[], group: string[]): string[] {
  return names.filter((name) => group.includes(name));
}

describe("The tools a run is offered for a vault's integrations", () => {
  it("has no Azure DevOps and no GitHub tool in a vault with neither", () => {
    const names = toolNamesOf({ ado: null, github: null });

    assert.deepEqual(offered(names, ADO_TOOLS), []);
    assert.deepEqual(offered(names, GITHUB_TOOLS), []);
  });

  it("has the Azure DevOps tools only in a vault with Azure DevOps", () => {
    const github = { api: {}, login: "me" };

    assert.deepEqual(offered(toolNamesOf({ ado: { client: {}, orgUrl: "https://dev.azure.com/org" }, github: null }), ADO_TOOLS), ADO_TOOLS);
    assert.deepEqual(offered(toolNamesOf({ ado: null, github }), ADO_TOOLS), []);
  });

  it("has the GitHub tools only in a vault with GitHub", () => {
    const ado = { client: {}, orgUrl: "https://dev.azure.com/org" };
    const withGitHub = offered(toolNamesOf({ ado: null, github: { api: {}, login: "me" } }), GITHUB_TOOLS);

    assert.deepEqual(withGitHub.sort(), GITHUB_TOOLS.sort());
    assert.deepEqual(offered(toolNamesOf({ ado, github: null }), GITHUB_TOOLS), []);
  });
});
