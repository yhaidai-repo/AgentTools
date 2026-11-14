import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { refreshSystemAgent, sharedSpecs, type AgentDefinition } from "@agenttools/config";
import { capabilityOf, ownedActions } from "@powerloom/core";
import { AGENT_DEFAULTS } from "../agentDefaults";
import { loadPrompt } from "../prompts";
import { classifyToolCall } from "../toolKinds";
import { grantSource } from "../toolset/toolSources";
import { READ_CODE_RULES_INTEGRATION, createReadCodeRulesTools } from "./readCodeRulesTool";

const NOTE = [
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

const GLOBAL = ["## Security", "### GR-001 Never log a token", "> **Active** · lesson · Created: 2026-11-14", "- Applies to: all"].join("\n");

async function vault(): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), "code-rules-"));

  await mkdir(join(root, "code-rules"), { recursive: true });
  await writeFile(join(root, "code-rules", "Repo.md"), NOTE);
  await writeFile(join(root, "code-rules", "global.md"), GLOBAL);

  return root;
}

function agentWith(integrations: Record<string, boolean>): AgentDefinition {
  const shipped = AGENT_DEFAULTS.find((agent) => agent.id === "better-review")!;

  return { ...shipped, capabilities: { ...shipped.capabilities, integrations } };
}

describe("read_code_rules", () => {
  it("gives the active rules of the run's repos and the global ones, with the example", async (t) => {
    const root = await vault();
    t.after(() => rm(root, { recursive: true, force: true }));

    const [tool] = createReadCodeRulesTools(agentWith({ [READ_CODE_RULES_INTEGRATION]: true }), root, ["Repo"]);
    const text = (await tool.handler({})).text;

    assert.match(text, /### RV-001/);
    assert.match(text, /db\.Orders\.Where/);
    assert.match(text, /### GR-001/);
    assert.doesNotMatch(text, /RV-002/);
  });

  it("narrows by category and by path, and says when nothing is left", async (t) => {
    const root = await vault();
    t.after(() => rm(root, { recursive: true, force: true }));

    const [tool] = createReadCodeRulesTools(agentWith({ [READ_CODE_RULES_INTEGRATION]: true }), root, ["Repo"]);

    assert.match((await tool.handler({ category: "naming" })).text, /RV-003/);
    assert.doesNotMatch((await tool.handler({ category: "naming" })).text, /RV-001/);
    assert.match((await tool.handler({ path: "src/Repositories/OrderRepository.cs" })).text, /RV-001/);
    assert.doesNotMatch((await tool.handler({ path: "src/Repositories/OrderRepository.cs" })).text, /RV-003/);
    assert.match((await tool.handler({ category: "Concurrency" })).text, /No active code rules for Repo or the vault's global notes \(category Concurrency\)/);
  });

  it("reads only the repos the run opened, plus the global note, and tolerates a vault without rules", async (t) => {
    const root = await mkdtemp(join(tmpdir(), "code-rules-empty-"));
    t.after(() => rm(root, { recursive: true, force: true }));

    const [tool] = createReadCodeRulesTools(agentWith({ [READ_CODE_RULES_INTEGRATION]: true }), root, ["Repo"]);

    assert.match((await tool.handler({})).text, /^No active code rules for Repo/);
    assert.doesNotMatch((await createReadCodeRulesTools(agentWith({ [READ_CODE_RULES_INTEGRATION]: true }), await vault(), ["Other"])[0].handler({})).text, /RV-001/);
  });

  it("is offered only where the grant is on", () => {
    assert.deepEqual(createReadCodeRulesTools(agentWith({ [READ_CODE_RULES_INTEGRATION]: false }), "/none", []), []);
    assert.deepEqual(createReadCodeRulesTools(agentWith({}), "/none", []), []);
  });
});

describe("the read code rules grant", () => {
  const byId = (id: string) => AGENT_DEFAULTS.find((agent) => agent.id === id)!;

  it("is on by default for Better Review, planning and implementation and off for the others", () => {
    const on = AGENT_DEFAULTS.filter((agent) => agent.capabilities.integrations[READ_CODE_RULES_INTEGRATION] === true).map((agent) => agent.id);

    assert.deepEqual(on, ["planning", "implementation", "better-review"]);
  });

  it("belongs to no one: any agent can be given it in Tools, as a shared switch a user's agent gets too", () => {
    const shipped = byId("better-refinement");
    const spec = shipped.integrationSpecs.find((entry) => entry.key === READ_CODE_RULES_INTEGRATION)!;

    assert.equal(spec.owner, undefined);
    assert.ok(sharedSpecs(shipped.integrationSpecs).some((entry) => entry.key === READ_CODE_RULES_INTEGRATION));
    assert.equal(ownedActions(AGENT_DEFAULTS).some((action) => action.key === READ_CODE_RULES_INTEGRATION), false);

    const granted = refreshSystemAgent({ ...shipped, capabilities: { ...shipped.capabilities, integrations: { ...shipped.capabilities.integrations, [READ_CODE_RULES_INTEGRATION]: true } } }, shipped, new Set()).agent;

    assert.equal(granted.capabilities.integrations[READ_CODE_RULES_INTEGRATION], true);
  });

  it("keeps a stored Better Review config's own choices and adds the default for the new grant", () => {
    const shipped = byId("better-review");
    const { [READ_CODE_RULES_INTEGRATION]: _dropped, ...older } = shipped.capabilities.integrations;
    const refreshed = refreshSystemAgent({ ...shipped, capabilities: { ...shipped.capabilities, integrations: { ...older, [READ_CODE_RULES_INTEGRATION]: false } } }, shipped, new Set()).agent;
    const fresh = refreshSystemAgent({ ...shipped, capabilities: { ...shipped.capabilities, integrations: older } }, shipped, new Set()).agent;

    assert.equal(refreshed.capabilities.integrations[READ_CODE_RULES_INTEGRATION], false);
    assert.equal(fresh.capabilities.integrations[READ_CODE_RULES_INTEGRATION], true);
  });

  it("reads as a docs read in the data access log and sits under docs in the Tools tab", () => {
    const agent = byId("planning");

    assert.equal(classifyToolCall("read_code_rules", { category: "Naming" }).kind, "docs");
    assert.equal(classifyToolCall("codeRules_read", { vault: "v" }).kind, "docs");
    assert.equal(classifyToolCall("codeRules_check", { vault: "v" }).kind, "docs");
    assert.equal(capabilityOf({ name: "read_code_rules", source: grantSource(agent, READ_CODE_RULES_INTEGRATION) }, ownedActions(AGENT_DEFAULTS)), "vault");
  });
});

describe("the prompts that use code rules", () => {
  it("tell Better Review about categories, scope, examples and replies, and planning and implementation to read the rules first", async () => {
    const review = await loadPrompt("better-review", { team: "Core" });
    const planning = await loadPrompt("planning", { team: "Core" });
    const implementation = await loadPrompt("implementation", { team: "Core" });

    assert.match(review.text, /`category`: the section it goes under/);
    assert.match(review.text, /`scope`: `repo` \(the default\)/);
    assert.match(review.text, /`example`: a few lines of Do \(and Don't\) code/);
    assert.match(review.text, /`suggested_reply` in `assess_reviewer_comment`.*Disagree needs one/s);
    assert.match(review.text, /Nothing is posted to Azure DevOps/);
    assert.match(planning.text, /then call `read_code_rules`/);
    assert.match(implementation.text, /then call `read_code_rules` before GSD writes any code/);
    assert.match(implementation.text, /A task of type `fix` is a review's fix task: follow `<fix-task>` in the first message/);
    assert.match(implementation.text, /call `read_code_rules` with its `path` and follow the rules/);
    assert.match(implementation.text, /Don't `hand_off` and don't create tasks: `write_fix_result` is the hand-over/);
    assert.match(review.text, /repeat its rule and applies_to word for word; a near copy is refused/);
    assert.doesNotMatch(review.text, /`scope`:.*repeat its rule/);
    assert.match(implementation.text, /Without `read_code_rules`, say so in `write_fix_result`'s summary/);
    assert.match(review.text, /Take a starter category or one the notes have \(the categories of `<code-rules>`\)/);
    assert.match(implementation.text, /Never push, never open a pull request/);
  });
});
