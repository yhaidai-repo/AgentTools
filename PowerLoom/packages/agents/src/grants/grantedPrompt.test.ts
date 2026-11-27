import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { ToolDefinition } from "@agenttools/runtime";
import { loadPrompt } from "../prompts";
import { grantedNames, grantedPrompt, renderGrantedBlocks } from "./grantedPrompt";

const SANDBOX_TOOLS = ["sandbox_open", "sandbox_restore", "sandbox_copy_attachment", "run_command"];
const SANDBOX_WORDS = /sandbox_open|sandbox_copy_attachment|sandbox_restore|run_command|Inspecting a file in the sandbox|open_repo/;

function toolsNamed(...names: string[]): ToolDefinition<any>[] {
  return names.map((name) => ({ name }) as ToolDefinition<any>);
}

function granted(...names: string[]): Set<string> {
  return grantedNames(toolsNamed(...names), {});
}

describe("renderGrantedBlocks", () => {
  it("keeps a block when every name it needs is granted", () => {
    const result = renderGrantedBlocks("a {{#needs x y}}B{{/needs}} c", granted("x", "y"));

    assert.deepEqual(result, { text: "a B c", missing: [] });
  });

  it("drops a block when one name is missing and names what is missing, once", () => {
    const result = renderGrantedBlocks("a {{#needs x y}}B{{/needs}} c {{#needs y}}D{{/needs}}", granted("x"));

    assert.deepEqual(result, { text: "a  c ", missing: ["y"] });
  });

  it("asks for built-in capabilities by @name", () => {
    const names = grantedNames([], { shell: true, editCode: false });

    assert.equal(renderGrantedBlocks("{{#needs @shell}}S{{/needs}}{{#needs @editCode}}E{{/needs}}", names).text, "S");
  });
});

describe("grantedPrompt", () => {
  it("adds one section that says what is missing and that it is a limitation, not a failure", () => {
    const text = grantedPrompt("Use it{{#needs open_repo}} with `open_repo`{{/needs}}.", granted());

    assert.match(text, /^Use it\./);
    assert.match(text, /## Not in this run\nYour Config does not give you: `open_repo`/);
    assert.match(text, /as a limitation/);
    assert.match(text, /not a failure: do not call `failure_report`/);
  });

  it("adds nothing when everything the prompt needs is granted", () => {
    assert.equal(grantedPrompt("x{{#needs a}}y{{/needs}}", granted("a")), "xy");
  });
});

describe("the shipped prompts", () => {
  const agents = ["better-refinement", "better-research", "planning", "implementation", "tech-writer", "vault-review"];

  for (const agent of agents) {
    it(`${agent} without the sandbox or open_repo grant has no instructions for them`, async () => {
      const prompt = await loadPrompt(agent, { team: "Catalog" });
      const text = grantedPrompt(prompt.text, granted());

      assert.doesNotMatch(text.split("## Not in this run")[0]!, SANDBOX_WORDS);
      assert.doesNotMatch(text, /\{\{[#/]needs/);
    });
  }

  it("the framework with the sandbox tools keeps the file inspection steps", async () => {
    const prompt = await loadPrompt("better-refinement", { team: "Catalog" });
    const text = grantedPrompt(prompt.text, granted(...SANDBOX_TOOLS, "open_repo"));

    assert.match(text, /## Inspecting a file in the sandbox/);
    assert.match(text, /any repo of the catalog with `open_repo`/);
    assert.doesNotMatch(text, /Not in this run/);
  });

  it("the implementation prompt without the sandbox says so and keeps the build rules", async () => {
    const prompt = await loadPrompt("implementation", { team: "Catalog" });
    const text = grantedPrompt(prompt.text, grantedNames(toolsNamed("hand_off"), { readCode: true, editCode: true, shell: true, subAgents: true }));

    assert.match(text, /Builds and tests run in the sandbox, also from GSD's sub-agents.* The sandbox has no network\. Code changes are made in the worktree/);
    assert.doesNotMatch(text, /call `sandbox_open` and `sandbox_restore` once|A new NuGet package goes through/);
    assert.match(text, /Your Config does not give you: .*`sandbox_restore`/);
    assert.match(text, /Never `git push`/);
  });

  it("the implementation prompt with neither the shell nor the sandbox tools has no build routing text", async () => {
    const prompt = await loadPrompt("implementation", { team: "Catalog" });
    const text = grantedPrompt(prompt.text, grantedNames(toolsNamed("hand_off"), {}));

    assert.doesNotMatch(text.split("## Not in this run")[0]!, /Builds and tests run in the sandbox|never in the sandbox/);
  });

  it("the planning prompt names only the built-in tools the run has", async () => {
    const prompt = await loadPrompt("planning", { team: "Catalog" });
    const text = grantedPrompt(prompt.text, grantedNames([], { readCode: true }));

    assert.match(text, /Read, Grep and Glob for the code; Skill to run GSD's commands\./);
    assert.doesNotMatch(text, /Bash for local git/);
  });
});
