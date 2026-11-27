import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import type { PowerLoomDb } from "@powerloom/db";
import type { ActionContext } from "../models/ActionContext";
import { actionToolName } from "../actionToolName";
import { ACTIONS } from "./actionRegistry";
import { checkCodeRulesAction } from "./checkCodeRulesAction";
import { CODE_RULE_MEANING_CHECK } from "./codeRuleMeaningCheck";
import { readCodeRulesAction } from "./readCodeRulesAction";
import { addCodeRuleAction } from "./addCodeRuleAction";
import { promoteCodeRulesAction } from "./promoteCodeRulesAction";
import { retireCodeRuleAction } from "./retireCodeRuleAction";
import { updateCodeRuleAction } from "./updateCodeRuleAction";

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

async function withVault(test: (context: ActionContext) => Promise<void>): Promise<void> {
  const parent = await mkdtemp(join(tmpdir(), "code-rules-actions-"));
  const prior = process.env.VAULTS_DIR;

  await mkdir(join(parent, "work", "code-rules"), { recursive: true });
  await writeFile(join(parent, "work", "code-rules", "Orders.md"), REPO_NOTE);
  await writeFile(join(parent, "work", "code-rules", "global.md"), GLOBAL_NOTE);
  process.env.VAULTS_DIR = parent;

  try {
    await test({ db: dbWithVault(), skills: {} } as unknown as ActionContext);
  } finally {
    if (prior === undefined) delete process.env.VAULTS_DIR;
    else process.env.VAULTS_DIR = prior;

    await rm(parent, { recursive: true, force: true });
  }
}

describe("codeRules.read", () => {
  it("is an MCP tool, read-only", () => {
    assert.equal(ACTIONS.some((action) => actionToolName(action.name) === "codeRules_read" && action.effect === "read"), true);
    assert.equal(ACTIONS.some((action) => actionToolName(action.name) === "codeRules_check" && action.effect === "read"), true);
    assert.equal(ACTIONS.some((action) => actionToolName(action.name) === "review_createFixTask"), true);
    assert.equal(ACTIONS.some((action) => action.name === "reviewRules.check"), false);
  });

  it("gives the repos' active rules and the global ones with their category, scope and example", async () => {
    await withVault(async (context) => {
      const result = await readCodeRulesAction.run(context, { vault: "work", repos: ["Orders"] });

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
      const security = await readCodeRulesAction.run(context, { vault: "work", repos: ["Orders"], category: "security" });
      const forPath = await readCodeRulesAction.run(context, { vault: "work", repos: ["Orders"], path: "src/Repositories/OrderRepository.cs" });
      const globalOnly = await readCodeRulesAction.run(context, { vault: "work", repos: [] });
      const unknown = await readCodeRulesAction.run(context, { vault: "work", repos: ["Nowhere"] });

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
      const result = await checkCodeRulesAction.run(context, { vault: "work", repo: "Orders" });

      assert.ok(result.ok);
      assert.deepEqual([result.value.path, result.value.activeRules, result.value.globalRules], ["code-rules/Orders.md", 2, 2]);
    });
  });

  it("checks a coding skill's coverage against the global rules too", async () => {
    await withVault(async (context) => {
      const skill = { content: ["---", "name: orders-code-rules", "description: Orders rules", "---", "- Filter in the query (RV-001).", "- Name things well (GR-002)."].join("\n") };
      const result = await checkCodeRulesAction.run({ ...context, skills: { read: async () => skill } } as unknown as ActionContext, { vault: "work", repo: "Orders", skill: "orders-code-rules" });

      assert.ok(result.ok);
      assert.deepEqual(result.value.skill?.cited, ["RV-001", "GR-002"]);
      assert.deepEqual(result.value.skill?.missing.map((rule) => rule.id), ["RV-003", "GR-001"]);
    });
  });

  it("refuses a repo with no note", async () => {
    await withVault(async (context) => {
      assert.deepEqual(await checkCodeRulesAction.run(context, { vault: "work", repo: "Nowhere" }), { ok: false, error: "work has no code rules for Nowhere (code-rules/Nowhere.md)." });
    });
  });
});

describe("codeRules.check repeats of a global rule", () => {
  const repeating = [
    "## Naming",
    "### RV-001 Name things well",
    "> **Active** · lesson · Created: 2026-11-14",
    "- Applies to: all",
    "",
    "### RV-002 Name things well everywhere in code",
    "> **Active** · lesson · Created: 2026-11-14",
    "- Applies to: all",
    "",
    "### RV-003 Name things well",
    "> **Active** · lesson · Created: 2026-11-14",
    "- Applies to: Tests",
    "",
    "### RV-004 Name things well",
    "> **Retired** · lesson · Created: 2026-11-14",
    "- Applies to: all",
    "",
    "### RV-005 Keep methods short",
    "> **Active** · lesson · Created: 2026-11-14",
    "- Applies to: all",
  ].join("\n");

  it("reports a repo rule that repeats or overlaps an active global rule with the same applies-to, and none that differ or are retired", async () => {
    await withVault(async (context) => {
      await writeFile(join(process.env.VAULTS_DIR!, "work", "code-rules", "Orders.md"), repeating);

      const result = await checkCodeRulesAction.run(context, { vault: "work", repo: "Orders" });

      assert.ok(result.ok);
      assert.deepEqual(result.value.repeatsOfGlobal.map((repeat) => [repeat.id, repeat.globalId, repeat.exact]), [["RV-001", "GR-002", true], ["RV-002", "GR-002", false]]);
      assert.deepEqual(result.value.duplicates, []);
    });
  });
});

describe("the actions that change code rules", () => {
  function fakePort() {
    const calls: unknown[][] = [];
    const answer = async (...args: unknown[]) => (calls.push(args), { ok: true as const, value: { path: "code-rules/Orders.md", id: "RV-001", change: "added" } });

    return { calls, context: { powerloom: { addCodeRule: answer, updateCodeRule: answer, retireCodeRule: answer, promoteCodeRules: answer } } as unknown as ActionContext };
  }

  it("are MCP tools that write, and say what to ask and to show the final text first", () => {
    const names = ["codeRules_add", "codeRules_update", "codeRules_retire", "codeRules_promote"];
    const actions = ACTIONS.filter((action) => names.includes(actionToolName(action.name)));

    assert.equal(actions.length, 4);
    assert.ok(actions.every((action) => action.effect === undefined && /show (the user|them)/i.test(action.description) && /ask/i.test(action.description)));
  });

  it("tell the caller to compare meaning itself and ask which wins, since no code finds contradictions", () => {
    const saving = [addCodeRuleAction, updateCodeRuleAction, promoteCodeRulesAction];

    assert.ok(saving.every((action) => action.description.endsWith(CODE_RULE_MEANING_CHECK)));
    assert.match(CODE_RULE_MEANING_CHECK, /codeRules_read.*skill_get.*ask which wins/);
    assert.match(checkCodeRulesAction.description, /does not look for contradictions.*ask which wins/);
  });

  it("send the rule to PowerLoom's API for the vault, with the example's missing Don't as null", async () => {
    const { calls, context } = fakePort();
    const added = await addCodeRuleAction.run(context, { vault: "work", scope: "repo", repo: "Orders", category: "Naming", rule: "Name things well", appliesTo: "all", why: "reads better", source: "chat", example: { language: "csharp", do: "var total = 1;" } });
    const updated = await updateCodeRuleAction.run(context, { vault: "work", repo: "Orders", id: "RV-001", why: "clearer", changeReason: "sharper" });
    const retired = await retireCodeRuleAction.run(context, { vault: "work", id: "GR-002", reason: "obsolete", replacedBy: "GR-003" });
    const promoted = await promoteCodeRulesAction.run(context, { vault: "work", category: "Naming", rule: "Name things well", appliesTo: "all", why: "reads better", rules: [{ repo: "Orders", id: "RV-001" }, { repo: "Shop", id: "RV-004", repoPart: "Shop names end in Id" }] });

    assert.ok(added.ok && updated.ok && retired.ok && promoted.ok);
    assert.deepEqual(calls[0], ["work", { scope: "repo", repo: "Orders", category: "Naming", rule: "Name things well", appliesTo: "all", why: "reads better", source: "chat", example: { language: "csharp", do: "var total = 1;", dont: null } }]);
    assert.deepEqual(calls[1], ["work", { repo: "Orders", id: "RV-001", why: "clearer", changeReason: "sharper" }]);
    assert.deepEqual(calls[2], ["work", { id: "GR-002", reason: "obsolete", replacedBy: "GR-003" }]);
    assert.deepEqual(calls[3], ["work", { category: "Naming", rule: "Name things well", appliesTo: "all", why: "reads better", rules: [{ repo: "Orders", id: "RV-001" }, { repo: "Shop", id: "RV-004", repoPart: "Shop names end in Id" }] }]);
  });

  it("refuse a language or repo name that could break the note's markdown", () => {
    const rule = { vault: "work", scope: "repo", repo: "Orders", category: "Naming", rule: "r", appliesTo: "all", why: "w", source: "s" };
    const example = (language: string) => ({ language, do: "x" });

    assert.equal(addCodeRuleAction.input.safeParse({ ...rule, example: example("csharp") }).success, true);
    assert.equal(addCodeRuleAction.input.safeParse({ ...rule, example: example("x\n```\n### RV-099 fake\n```y") }).success, false);
    assert.equal(addCodeRuleAction.input.safeParse({ ...rule, repo: "Evil\ntitle: x" }).success, false);
    assert.equal(retireCodeRuleAction.input.safeParse({ vault: "work", repo: "a/b", id: "RV-001", reason: "r" }).success, false);
  });

  it("refuse an id that is not a rule id, a multi-line rule and an empty promotion before calling PowerLoom", () => {
    assert.equal(retireCodeRuleAction.input.safeParse({ vault: "work", id: "XX-1", reason: "r" }).success, false);
    assert.equal(addCodeRuleAction.input.safeParse({ vault: "work", scope: "global", category: "Naming", rule: "a\nb", appliesTo: "all", why: "w", source: "s" }).success, false);
    assert.equal(promoteCodeRulesAction.input.safeParse({ vault: "work", category: "Naming", rule: "r", appliesTo: "all", why: "w", rules: [] }).success, false);
  });
});
