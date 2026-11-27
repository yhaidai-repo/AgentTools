import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { refreshSystemAgent, sharedSpecs } from "@agenttools/config";
import { capabilityOf, ownedActions } from "@powerloom/core";
import { AGENT_DEFAULTS } from "../agentDefaults";
import { loadPrompt } from "../prompts";
import { classifyToolCall } from "../toolKinds";
import { grantSource } from "../toolset/toolSources";
import { agentOf } from "../userActions/testing/grantedUserAction";
import { READ_CODE_RULES_INTEGRATION } from "./readCodeRulesIntegration";

describe("the read code rules grant", () => {
  it("is on by default for Better Review, planning and implementation and off for the others", () => {
    const on = AGENT_DEFAULTS.filter((agent) => agent.capabilities.integrations[READ_CODE_RULES_INTEGRATION] === true).map((agent) => agent.id);

    assert.deepEqual(on, ["planning", "implementation", "better-review"]);
  });

  it("belongs to no one: any agent can be given it in Tools, as a shared switch a user's agent gets too", () => {
    const shipped = agentOf("better-refinement");
    const spec = shipped.integrationSpecs.find((entry) => entry.key === READ_CODE_RULES_INTEGRATION)!;

    assert.equal(spec.owner, undefined);
    assert.ok(sharedSpecs(shipped.integrationSpecs).some((entry) => entry.key === READ_CODE_RULES_INTEGRATION));
    assert.equal(ownedActions(AGENT_DEFAULTS).some((action) => action.key === READ_CODE_RULES_INTEGRATION), false);

    const granted = refreshSystemAgent({ ...shipped, capabilities: { ...shipped.capabilities, integrations: { ...shipped.capabilities.integrations, [READ_CODE_RULES_INTEGRATION]: true } } }, shipped, new Set()).agent;

    assert.equal(granted.capabilities.integrations[READ_CODE_RULES_INTEGRATION], true);
  });

  it("keeps a stored Better Review config's own choices and adds the default for the new grant", () => {
    const shipped = agentOf("better-review");
    const { [READ_CODE_RULES_INTEGRATION]: _dropped, ...older } = shipped.capabilities.integrations;
    const refreshed = refreshSystemAgent({ ...shipped, capabilities: { ...shipped.capabilities, integrations: { ...older, [READ_CODE_RULES_INTEGRATION]: false } } }, shipped, new Set()).agent;
    const fresh = refreshSystemAgent({ ...shipped, capabilities: { ...shipped.capabilities, integrations: older } }, shipped, new Set()).agent;

    assert.equal(refreshed.capabilities.integrations[READ_CODE_RULES_INTEGRATION], false);
    assert.equal(fresh.capabilities.integrations[READ_CODE_RULES_INTEGRATION], true);
  });

  it("reads as a docs read in the data access log and sits under docs in the Tools tab", () => {
    const agent = agentOf("planning");

    assert.equal(classifyToolCall("codeRules_read", { vault: "v" }).kind, "docs");
    assert.equal(classifyToolCall("codeRules_check", { vault: "v" }).kind, "docs");
    assert.equal(capabilityOf({ name: "codeRules_read", source: grantSource(agent, READ_CODE_RULES_INTEGRATION) }, ownedActions(AGENT_DEFAULTS)), "vault");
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
    assert.match(planning.text, /then call `codeRules_read`/);
    assert.match(implementation.text, /then call `codeRules_read` before GSD writes any code/);
    assert.match(implementation.text, /A task of type `fix` is a review's fix task: follow `<fix-task>` in the first message/);
    assert.match(implementation.text, /call `codeRules_read` with its `path` and follow the rules/);
    assert.match(implementation.text, /Don't `hand_off` and don't create tasks: `write_fix_result` is the hand-over/);
    assert.match(review.text, /repeat its rule and applies_to word for word; a near copy is refused/);
    assert.doesNotMatch(review.text, /`scope`:.*repeat its rule/);
    assert.match(implementation.text, /Without `codeRules_read`, say so in `write_fix_result`'s summary/);
    assert.match(review.text, /Take a starter category or one the notes have \(the categories of `<code-rules>`\)/);
    assert.match(implementation.text, /Never push, never open a pull request/);
  });
});
