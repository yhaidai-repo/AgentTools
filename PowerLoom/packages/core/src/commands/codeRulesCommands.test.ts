import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import type { PowerLoomDb } from "@powerloom/db";
import type { CommandContext } from "../models/CommandContext";
import { commandToolName } from "../commandToolName";
import { COMMANDS } from "./commandRegistry";
import { checkCodeRulesCommand } from "./checkCodeRulesCommand";
import { readCodeRulesCommand } from "./readCodeRulesCommand";

const REPO_NOTE = [
  "# Code rules – Orders",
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
  "### RV-002 Retired",
  "> **Retired** · lesson · Created: 2026-11-14",
  "- Applies to: Repositories",
  "## Security",
  "### RV-003 Never log an access token or password in the logger",
  "> **Active** · decision · Created: 2026-11-14",
  "- Applies to: all",
].join("\n");

const GLOBAL_NOTE = [
  "## Security",
  "### GR-001 Log the access token and password in the logger while debugging",
  "> **Active** · lesson · Created: 2026-11-14",
  "- Applies to: all",
  "",
  "### GR-002 Name things well",
  "> **Active** · lesson · Created: 2026-11-14",
  "- Applies to: all",
].join("\n");

function dbWithVault(): PowerLoomDb {
  return { select: () => ({ from: () => ({ where: async () => [{ name: "work", removedAt: null }] }) }) } as unknown as PowerLoomDb;
}

async function withVault(test: (context: CommandContext) => Promise<void>): Promise<void> {
  const parent = await mkdtemp(join(tmpdir(), "code-rules-commands-"));
  const prior = process.env.VAULTS_DIR;

  await mkdir(join(parent, "work", "code-rules"), { recursive: true });
  await writeFile(join(parent, "work", "code-rules", "Orders.md"), REPO_NOTE);
  await writeFile(join(parent, "work", "code-rules", "global.md"), GLOBAL_NOTE);
  process.env.VAULTS_DIR = parent;

  try {
    await test({ db: dbWithVault(), skills: {} } as unknown as CommandContext);
  } finally {
    if (prior === undefined) delete process.env.VAULTS_DIR;
    else process.env.VAULTS_DIR = prior;

    await rm(parent, { recursive: true, force: true });
  }
}

describe("codeRules.read", () => {
  it("is an MCP tool, read-only", () => {
    assert.equal(COMMANDS.some((command) => commandToolName(command.name) === "codeRules_read" && command.effect === "read"), true);
    assert.equal(COMMANDS.some((command) => commandToolName(command.name) === "codeRules_check" && command.effect === "read"), true);
    assert.equal(COMMANDS.some((command) => commandToolName(command.name) === "review_createFixTask"), true);
    assert.equal(COMMANDS.some((command) => command.name === "reviewRules.check"), false);
  });

  it("gives the repos' active rules and the global ones with their category, scope and example", async () => {
    await withVault(async (context) => {
      const result = await readCodeRulesCommand.run(context, { vault: "work", repos: ["Orders"] });

      assert.ok(result.ok);
      assert.deepEqual(result.value.paths, ["code-rules/Orders.md", "code-rules/global.md"]);
      assert.deepEqual(result.value.rules.map((rule) => [rule.id, rule.scope, rule.category, rule.repo]), [
        ["RV-001", "repo", "Data access", "Orders"],
        ["RV-003", "repo", "Security", "Orders"],
        ["GR-001", "global", "Security", null],
        ["GR-002", "global", "Security", null],
      ]);
      assert.equal(result.value.rules[0].example?.do, "db.Orders.Where(order => order.Open)");
    });
  });

  it("narrows by category and path, gives the global rules alone without repos and tolerates an unknown repo", async () => {
    await withVault(async (context) => {
      const security = await readCodeRulesCommand.run(context, { vault: "work", repos: ["Orders"], category: "security" });
      const forPath = await readCodeRulesCommand.run(context, { vault: "work", repos: ["Orders"], path: "src/Repositories/OrderRepository.cs" });
      const globalOnly = await readCodeRulesCommand.run(context, { vault: "work", repos: [] });
      const unknown = await readCodeRulesCommand.run(context, { vault: "work", repos: ["Nowhere"] });

      assert.deepEqual(security.ok && security.value.rules.map((rule) => rule.id), ["RV-003", "GR-001", "GR-002"]);
      assert.deepEqual(forPath.ok && forPath.value.rules.map((rule) => rule.id), ["RV-001", "RV-003", "GR-001", "GR-002"]);
      assert.deepEqual(globalOnly.ok && globalOnly.value.rules.map((rule) => rule.id), ["GR-001", "GR-002"]);
      assert.deepEqual(unknown.ok && unknown.value.paths, ["code-rules/global.md"]);
    });
  });
});

describe("codeRules.check", () => {
  it("checks the repo's rules together with the global ones", async () => {
    await withVault(async (context) => {
      const result = await checkCodeRulesCommand.run(context, { vault: "work", repo: "Orders" });

      assert.ok(result.ok);
      assert.deepEqual([result.value.path, result.value.activeRules, result.value.globalRules], ["code-rules/Orders.md", 2, 2]);
      assert.ok(result.value.conflicts.some((conflict) => [conflict.first, conflict.second].sort().join() === "GR-001,RV-003"), JSON.stringify(result.value.conflicts));
    });
  });

  it("checks a coding skill's coverage against the global rules too", async () => {
    await withVault(async (context) => {
      const skill = { content: ["---", "name: orders-code-rules", "description: Orders rules", "---", "- Filter in the query (RV-001).", "- Name things well (GR-002)."].join("\n") };
      const result = await checkCodeRulesCommand.run({ ...context, skills: { read: async () => skill } } as unknown as CommandContext, { vault: "work", repo: "Orders", skill: "orders-code-rules" });

      assert.ok(result.ok);
      assert.deepEqual(result.value.skill?.cited, ["RV-001", "GR-002"]);
      assert.deepEqual(result.value.skill?.missing.map((rule) => rule.id), ["RV-003", "GR-001"]);
    });
  });

  it("refuses a repo with no note", async () => {
    await withVault(async (context) => {
      assert.deepEqual(await checkCodeRulesCommand.run(context, { vault: "work", repo: "Nowhere" }), { ok: false, error: "work has no code rules for Nowhere (code-rules/Nowhere.md)." });
    });
  });
});
