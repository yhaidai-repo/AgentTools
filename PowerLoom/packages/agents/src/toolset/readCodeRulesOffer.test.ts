import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it, type TestContext } from "node:test";
import type { AgentDefinition } from "@agenttools/config";
import { READ_CODE_RULES_INTEGRATION } from "../codeRules/readCodeRulesIntegration";
import { agentOf } from "../userActions/testing/grantedUserAction";
import { runToolsetOf } from "./catalog/everyTool";
import { dbAnswering, depsOf } from "./catalog/standIns";

const REPO_NOTE = [
  "# Code rules – Repo",
  "## Data access",
  "### RV-001 Filter in the query, not in memory",
  "> **Active** · lesson · Created: 2026-11-14",
  "- Applies to: Repositories",
  "",
  "**Example**",
  "",
  "Do:",
  "",
  "```csharp",
  "db.Orders.Where(order => order.Open)",
  "```",
  "",
  "### RV-002 Retired rule",
  "> **Retired** · lesson · Created: 2026-11-14",
  "- Applies to: Repositories",
  "## Naming",
  "### RV-003 Name queues after their consumer",
  "> **Active** · decision · Created: 2026-11-14",
  "- Applies to: Messaging",
].join("\n");

const GLOBAL_NOTE = ["## Security", "### GR-001 Never log a token", "> **Active** · lesson · Created: 2026-11-14", "- Applies to: all"].join("\n");

// A vaults root with the run's vault "work"; the run opens the repo "Repo" (runToolsetOf).
async function vaultsWith(test: TestContext, notes: Record<string, string>): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), "code-rules-run-"));
  const prior = process.env.VAULTS_DIR;

  await mkdir(join(root, "work", "code-rules"), { recursive: true });

  for (const [name, text] of Object.entries(notes)) {
    await writeFile(join(root, "work", "code-rules", `${name}.md`), text);
  }

  process.env.VAULTS_DIR = root;
  test.after(async () => {
    if (prior === undefined) delete process.env.VAULTS_DIR;
    else process.env.VAULTS_DIR = prior;

    await rm(root, { recursive: true, force: true });
  });

  return join(root, "work");
}

async function toolsetOf(agent: AgentDefinition, docsRoot: string) {
  const deps = depsOf({ db: dbAnswering([{ name: "work", removedAt: null }]) });

  return runToolsetOf(agent, "planning", { docsRoot, writers: [] }, deps);
}

async function readerOf(docsRoot: string) {
  const toolset = await toolsetOf(agentOf("planning"), docsRoot);

  return toolset.tools("first message").find((tool) => tool.name === "codeRules_read")!;
}

describe("codeRules_read in a run's tools", () => {
  it("is given to an agent with the grant and listed in the Tools tab under the grant's name", async (t) => {
    const toolset = await toolsetOf(agentOf("planning"), await vaultsWith(t, {}));
    const offered = toolset.offered.filter((tool) => tool.name === "codeRules_read");

    assert.deepEqual(offered.map((tool) => [tool.source, tool.annotations]), [["Read code rules", { readOnly: true }]]);
  });

  it("is not given to an agent without the grant", async (t) => {
    const planning = agentOf("planning");
    const without = { ...planning, capabilities: { ...planning.capabilities, integrations: { ...planning.capabilities.integrations, [READ_CODE_RULES_INTEGRATION]: false } } };
    const toolset = await toolsetOf(without, await vaultsWith(t, {}));

    assert.equal(toolset.offered.some((tool) => tool.name === "codeRules_read"), false);
  });

  it("takes no vault or repos, and gives the active rules of the run's repos and the global ones as text, recorded as a source", async (t) => {
    const reader = await readerOf(await vaultsWith(t, { Repo: REPO_NOTE, Other: REPO_NOTE.replace("RV-001", "RV-900"), global: GLOBAL_NOTE }));

    const { text } = await reader.handler({});

    assert.deepEqual(Object.keys(reader.input), ["category", "path"]);
    assert.match(text, /^Repos this run has open: Repo\.\n\n# Rules of Repo \(code-rules\/Repo\.md\)/);
    assert.match(text, /### RV-001/);
    assert.match(text, /db\.Orders\.Where/);
    assert.match(text, /### GR-001/);
    assert.doesNotMatch(text, /RV-002|RV-900/);
    assert.match(text, /\[source S1\]\n\[turns: /);
  });

  it("narrows by category and by path, and says when nothing is left", async (t) => {
    const reader = await readerOf(await vaultsWith(t, { Repo: REPO_NOTE, global: GLOBAL_NOTE }));
    const read = async (input: Record<string, unknown>) => (await reader.handler(input)).text;

    assert.match(await read({ category: "naming" }), /RV-003/);
    assert.doesNotMatch(await read({ category: "naming" }), /RV-001/);
    assert.match(await read({ path: "src/Repositories/OrderRepository.cs" }), /RV-001/);
    assert.doesNotMatch(await read({ path: "src/Repositories/OrderRepository.cs" }), /RV-003/);
    assert.match(await read({ category: "Concurrency" }), /^Repos this run has open: Repo\.\n\nNo active code rules for Repo or the vault's global notes \(category Concurrency\)/);
  });

  it("tolerates a vault without rules", async (t) => {
    const reader = await readerOf(await vaultsWith(t, {}));

    assert.match((await reader.handler({})).text, /^Repos this run has open: Repo\.\n\nNo active code rules for Repo or the vault's global notes\./);
  });
});
