import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { AgentDefinition } from "@agenttools/config";
import type { ToolDefinition } from "@agenttools/runtime";
import type { CommandContext } from "@powerloom/core";
import type { localItem } from "@powerloom/db";
import { AGENT_DEFAULTS } from "../agentDefaults";
import type { AgentRunSession } from "../AgentRunSession";
import type { RepoAccess } from "../models/RepoAccess";
import { chatSessionTools } from "../chat/chatTools";
import { CHAT_AGENT_ID } from "../chat/models/ChatPrincipal";
import { DuplicateGuard } from "../DuplicateGuard";
import { openRepos } from "../repos/openRepos";
import { loadStageSkills } from "../stage";
import type { TaskContext } from "../models/TaskContext";
import { FIX_TASK_TYPE } from "../fix/fixTaskType";
import { RefinementWriter } from "../betterRefinement/RefinementWriter";
import { VaultReviewWriter } from "../vaultReview/VaultReviewWriter";
import type { RunWriter } from "./models/RunWriter";
import { BROWSER_INTEGRATION } from "../browser/browserToolset";
import { DEVHUB_INTEGRATION } from "../devHubTools";
import { DEMONSTRATION_INTEGRATION } from "../demonstration/DemonstrationWriter";
import { AgentToolset, grantedWriters } from "./AgentToolset";

type ItemRow = typeof localItem.$inferSelect;

// A stand-in for every service a builder reads from the deps: any property is another stand-in, so each integration
// builds its tools. Not awaitable, so `await` on it returns it.
function anything(): any {
  return new Proxy(function standIn() {}, {
    get: (_target, key) => (key === "then" ? undefined : valueOf(key)),
    apply: () => anything(),
  });
}

function valueOf(key: string | symbol): unknown {
  if (key === Symbol.toPrimitive) {
    return () => "stand-in";
  }

  return typeof key === "symbol" ? undefined : anything();
}

// A database whose every query answers with the same rows.
function dbAnswering(rows: unknown[]): any {
  return new Proxy(function query() {}, {
    get: (_target, key) => (key === "then" ? (resolve: (rows: unknown[]) => unknown) => resolve(rows) : dbAnswering(rows)),
    apply: () => dbAnswering(rows),
  });
}

function azureOf(): any {
  const resource = (kind: string) => ({ name: `${kind}-one`, kind, target: `${kind}-target`, secret: "", display: kind, enabled: true });
  const tool = (name: string) => ({ name, description: name, inputSchema: { type: "object", properties: {} }, readOnly: true });

  return {
    settings: { enabledKinds: { azureAccess: true, cosmos: true, serviceBus: true, mongo: true }, resources: ["cosmos", "serviceBus", "mongo"].map(resource) },
    server: { tools: () => [tool("monitor_query"), tool("cosmos_query")], call: anything() },
    serviceBus: anything(),
    mongo: anything(),
  };
}

function depsOf(overrides: Record<string, unknown> = {}): any {
  const connection = { name: "pos", server: "sql01", database: "Pos", connectionString: "Server=sql01", enabled: true };
  const known = {
    db: dbAnswering([]),
    docsRoot: "/vaults/work",
    vaultRoot: "/vaults/work-backlog",
    docsVaultName: "work",
    repoCacheRoot: "/cache",
    powerloomUrl: "http://powerloom",
    docsExclude: [],
    skillFolders: [],
    sql: { reader: anything(), connections: [connection] },
    azure: azureOf(),
    captureRules: { guidance: ["One fact per bullet"], draft: { namePattern: "^[a-z-]+$", notePathPattern: "^draft/", maxLines: 40 } },
    localSql: { reader: anything(), writer: anything(), connections: [connection] },
    ...overrides,
  };

  return new Proxy(known, { get: (target, key) => (key in target ? (target as any)[key] : valueOf(key)) });
}

function everyIntegrationOn(agent: AgentDefinition): AgentDefinition {
  const keys = [BROWSER_INTEGRATION, DEVHUB_INTEGRATION, ...AGENT_DEFAULTS.flatMap((other) => [...Object.keys(other.capabilities.integrations ?? {}), ...(other.integrationSpecs ?? []).map((spec) => spec.key)])];
  const integrations = Object.fromEntries(keys.map((key) => [key, true]));

  return { ...agent, capabilities: { ...agent.capabilities, integrations } };
}

function repoDepsOf(): any {
  const catalogRow = { id: "repo-1", vault: "demo", name: "Repo", remoteUrl: "https://example.com/Repo.git", defaultBranch: "main", excluded: false };
  const repoCache = { root: "/cache", refs: anything(), acquire: async () => ({ Repo: "abc1234" }), release: () => {} };

  return depsOf({ db: dbAnswering([catalogRow]), repoCache });
}

function openedRepos(agent: AgentDefinition): Promise<RepoAccess> {
  const session = { runId: 1, phase: async () => {} } as unknown as AgentRunSession;

  return openRepos({ agent, deps: repoDepsOf() } as unknown as TaskContext, session, [{ vault: "demo", names: ["Repo"] }]);
}

// The writers that only know their tools after the runner built their first-message blocks (a vault's scope, the skills
// to recommend) get that state here, as that step needs the vault, the database and the repos.
function preparedWriters(context: TaskContext, task: ItemRow): RunWriter[] {
  const writers = grantedWriters(context, task);

  writers.forEach(prepareWriter);

  return writers;
}

function prepareWriter(writer: RunWriter): void {
  if (writer instanceof VaultReviewWriter) {
    withVaultScope(writer);
  }

  if (writer instanceof RefinementWriter) {
    withNoRecommendableSkills(writer);
  }
}

function withVaultScope(writer: VaultReviewWriter): void {
  Object.assign(writer, { scope: anything() });
}

function withNoRecommendableSkills(writer: RefinementWriter): void {
  Object.assign(writer, { recommendable: [] });
}

async function runToolsOf(agent: AgentDefinition, kind: string): Promise<ToolDefinition<any>[]> {
  const deps = depsOf();
  const context = { agent, deps, skills: await loadStageSkills(deps, { ...agent, skills: [] }, null) } as unknown as TaskContext;
  const task = { id: "T-7-001", kind, pbiId: 7, vault: "demo", title: "Task", body: "", data: {} } as unknown as ItemRow;

  return AgentToolset.open(context, { runId: 1 } as unknown as AgentRunSession, task, { repos: await openedRepos(agent), guard: DuplicateGuard.none(), depth: 1, writers: preparedWriters(context, task) }).then((toolset) => toolset.tools("first message"));
}

function chatToolsOf(agent: AgentDefinition): ToolDefinition<any>[] {
  return chatSessionTools(depsOf(), agent, { vault: "work", client: "test", sessionId: "s1" }, {} as CommandContext).tools;
}

function unannotated(tools: ToolDefinition<any>[]): string[] {
  return tools.filter((tool) => !isAnnotated(tool)).map((tool) => tool.name);
}

function isAnnotated(tool: ToolDefinition<any>): boolean {
  const annotations = tool.annotations;

  return annotations !== undefined && annotations !== null && (annotations.readOnly !== undefined || annotations.destructive !== undefined);
}

function withoutIntegration(agent: AgentDefinition, key: string): AgentDefinition {
  return { ...agent, capabilities: { ...agent.capabilities, integrations: { ...agent.capabilities.integrations, [key]: false } } };
}

describe("every agent tool says whether it changes something", () => {
  const everyone = everyIntegrationOn(AGENT_DEFAULTS.find((agent) => agent.id === "planning")!);

  it("in a run with every integration and writer granted", async () => {
    const tools = await runToolsOf(everyone, "planning");

    assert.ok(tools.length > 100, `only ${tools.length} tools were built`);
    assert.deepEqual(unannotated(tools), []);
  });

  it("in a fix run, which has the fix writer and the DevHub and browser tools a demonstration run narrows", async () => {
    const tools = await runToolsOf(withoutIntegration(everyone, DEMONSTRATION_INTEGRATION), FIX_TASK_TYPE);
    const names = tools.map((tool) => tool.name);

    for (const name of ["start_stack", "browser_click", "http_request", "write_fix_result"]) {
      assert.ok(names.includes(name), `${name} was not built`);
    }

    assert.deepEqual(unannotated(tools), []);
  });

  it("in a chat session with every integration granted", () => {
    const chat = everyIntegrationOn(AGENT_DEFAULTS.find((agent) => agent.id === CHAT_AGENT_ID)!);
    const tools = chatToolsOf(chat);

    assert.ok(tools.length > 50, `only ${tools.length} tools were built`);
    assert.deepEqual(unannotated(tools), []);
  });
});
