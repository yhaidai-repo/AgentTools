import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { composePrompt, loadAgentPrompt, loadPrompt } from "./prompts";

const FRAMEWORK = "<!-- prompt: framework · version: v2 -->\n## How you work\nVerify first.\n";

async function readFramework(name: string): Promise<string> {
  assert.equal(name, "_framework");

  return FRAMEWORK;
}

describe("composePrompt", () => {
  it("inserts the framework and records both versions", async () => {
    const raw = "<!-- prompt: better-research · version: v1 -->\n{{framework}}\n\nYou are research of {{team}}.";

    const prompt = await composePrompt(raw, { team: "Catalog" }, readFramework);

    assert.equal(prompt.text, "## How you work\nVerify first.\n\nYou are research of Catalog.");
    assert.equal(prompt.version, "v1+framework.v2");
  });

  it("leaves a prompt without the placeholder as it was", async () => {
    const raw = "<!-- prompt: research · version: v10 -->\nYou are research of {{team}}.";
    const unread = async (): Promise<string> => assert.fail("the framework must not be read");

    const prompt = await composePrompt(raw, { team: "Catalog" }, unread);

    assert.deepEqual(prompt, { text: "You are research of Catalog.", version: "v10" });
  });
});

describe("loadPrompt", () => {
  it("keeps today's prompts unchanged", async () => {
    const prompt = await loadPrompt("tech-writer", { team: "Catalog" });

    assert.equal(prompt.version, "v17");
    assert.doesNotMatch(prompt.text, /How you work/);
  });

  it("gives the planning prompt the framework, GSD's steps and the gated review hand-off", async () => {
    const prompt = await loadPrompt("planning", { team: "Catalog" });

    assert.match(prompt.version, /^v12\+framework\./);
    assert.match(prompt.text, /call `plan_mode\(\{mode, reason\}\)` before any GSD step/);
    assert.match(prompt.text, /Trivial or medium: follow that mode's steps in the checklist/);
    assert.match(prompt.text, /for trivial and medium also `quick_task`/);
    assert.match(prompt.text, /Large: a plan-phase takes long/);
    assert.match(prompt.text, /Never run GSD's build commands \(`gsd-quick`, `gsd-fast`, `gsd-execute-phase`\)/);
    assert.match(prompt.text, /"GSD roles on Codex" section, start GSD's sub-agents as it says/);
    assert.match(prompt.text, /How you work/);
    assert.match(prompt.text, /gsd-discuss-phase` with `<phase> --auto`/);
    assert.match(prompt.text, /PowerLoom refuses `gsd-plan-phase` and GSD's sub-agents/);
    assert.match(prompt.text, /On Codex it can't refuse `spawn_agent`: after that question you must start no sub-agent/);
    assert.match(prompt.text, /`intent: "review"`, `gate: "approve"`/);
    assert.match(prompt.text, /`depends_on: \["new:1"\]`/);
    assert.match(prompt.text, /`<run-config>` in the first message/);
    assert.match(prompt.text, /A user-visible choice no source decides .* also one `--assumptions` lists or `--auto` settles as `\[auto\]`/);
    assert.match(prompt.text, /Ask it with `user_decides: true`; never keep it in `write_plan\.assumptions`/);
    assert.match(prompt.text, /Implementation task, when `must hand off` names `implement`/);
    assert.match(prompt.text, /Approval `auto`: no review/);
    assert.doesNotMatch(prompt.text, /write_design/);
    assert.match(prompt.text, /a task when it has no PBI/);
    assert.match(prompt.text, /`powerloom\/task-<id>` for a task/);
  });

  it("gives the implementation prompt the outcome first, GSD's execution, the sandbox builds and the hand-over without a push", async () => {
    const prompt = await loadPrompt("implementation", { team: "Catalog" });

    assert.match(prompt.version, /^v17\+framework\./);
    assert.match(prompt.text, /Follow the `Mode:` line of `<implementation>`: it is planning's choice, never choose another/);
    assert.match(prompt.text, /the sandbox build and test `write_implementation` requires are the proof/);
    assert.match(prompt.text, /in medium and large, never skip GSD's execute and verify to edit by hand/);
    assert.match(prompt.text, /"GSD roles on Codex" section, start GSD's sub-agents as it says/);
    assert.match(prompt.text, /call `sandbox_open` and `sandbox_restore` once/);
    assert.match(prompt.text, /A hand-back to planning or a blocking question ends the build/);
    assert.match(prompt.text, /On Codex it can't refuse `spawn_agent`: after either hand-off you must start no sub-agent/);
    assert.match(prompt.text, /A user-visible choice no source decides .*`hand_off` with `to: "person"`, `item: "question"`, `blocking: true`, `intent: "ask"` and `user_decides: true`/);
    assert.match(prompt.text, /Never hand over unbuilt code .* a restore or build failure the code can't fix is a blocker/);
    assert.match(prompt.text, /\("unreachable"\) is retried in this run, not assumed/);
    assert.match(prompt.text, /A new NuGet package goes through `sandbox_restore` with `packages`, then a PackageReference in the worktree/);
    assert.doesNotMatch(prompt.text, /don't run in the worktree's shell/);
    assert.match(prompt.text, /How you work/);
    assert.match(prompt.text, /`outcome="replan"`: build nothing\. `hand_off` to `planning` with `intent: "continue"`/);
    assert.match(prompt.text, /Skill `gsd-execute-phase` with `<phase>`/);
    assert.match(prompt.text, /answer `skip: needs a person: <why>`/);
    assert.match(prompt.text, /Hand over exactly as the `Hand-over` line of `<implementation>` says/);
    assert.match(prompt.text, /each next step it names with `intent: \"continue\"`/);
    assert.match(prompt.text, /says not to hand the branch to a person, don't/);
    assert.match(prompt.text, /needs no plan approval/);
    assert.match(prompt.text, /Never `git push`, never open a pull request, never run GSD's ship step/);
    assert.match(prompt.text, /PowerLoom folds them into one commit `#<id> <commit_summary>`.*never squash, amend, reset or rebase the branch yourself/);
    assert.match(prompt.text, /a task without a PBI/);
    assert.match(prompt.text, /`powerloom\/task-<id>`/);
  });

  it("has the implementation agent fix every rule break before the hand-over, or ask a person with a blocking question", async () => {
    const prompt = await loadPrompt("implementation", { team: "Catalog" });

    assert.match(prompt.text, /\.claude\/powerloom-skills\/powerloom-code-rules\/SKILL\.md/);
    assert.match(prompt.text, /A rule break is never part of what stays open/);
    assert.match(prompt.text, /never record it as deferred, skipped or accepted/);
    assert.match(prompt.text, /`item: "question"`, `intent: "ask"`, blocking/);
  });

  it("gives the autotest prompt the continue and hand-off rules", async () => {
    const prompt = await loadPrompt("autotest", { team: "Catalog" });

    assert.match(prompt.version, /^v20\+framework\./);
    assert.match(prompt.text, /acceptance criteria of a PBI, or of a task without a PBI/);
    assert.match(prompt.text, /Use Azure DevOps only when your tools list it \(`read_test_cases`\)/);
    assert.match(prompt.text, /When you cannot read any, write every case yourself from the criteria/);
    assert.match(prompt.text, /Each bug in `<bugs-to-retest>` is a case too/);
    assert.match(prompt.text, /Before delegating missing test data to Refinement, use the granted database tools to search/);
    assert.match(prompt.text, /## Continuing from a previous report/);
    assert.match(prompt.text, /An API criterion is proven with `http_request` alone/);
    assert.match(prompt.text, /a cancelled one is the user's decision not to do it/);
    assert.match(prompt.text, /The branch the task names is started as named/);
    assert.match(prompt.text, /An action that may have changed state or cost money \(a submit, a save, a call to a paid or external service\) is never simply repeated/);
    assert.match(prompt.text, /a new commit on the same branch is a change/);
    assert.match(prompt.text, /A background host runs \*\*no\*\* worker unless `start_stack`'s `config` names it/);
  });

  it("gives the autotest prompt the test suite, feature notes and regression rules", async () => {
    const prompt = await loadPrompt("autotest", { team: "Catalog" });

    assert.match(prompt.text, /## Test suite/);
    assert.match(prompt.text, /## Feature notes as criteria/);
    assert.match(prompt.text, /## Regression mode/);
    assert.match(prompt.text, /A saved case that covers a criterion is cited, not planned again: ref `CASE-<n>`/);
    assert.match(prompt.text, /Every other case names its `feature`/);
    assert.match(prompt.text, /give `change_reason`/);
    assert.match(prompt.text, /is an outdated_case finding/);
    assert.match(prompt.text, /a regression run asks nothing/);
  });
});

describe("loadAgentPrompt", () => {
  it("runs a stored prompt under its version, with the framework filled in", async () => {
    const prompt = await loadAgentPrompt("security-review", { text: ["{{framework}}", "", "Review {{team}} for secrets."].join("\n"), version: 3 }, { team: "Catalog" });

    assert.match(prompt.version, /^ui-v3\+framework\./);
    assert.match(prompt.text, /How you work/);
    assert.match(prompt.text, /Review Catalog for secrets\./);
  });

  it("falls back to the agent's prompt file while the stored prompt is empty", async () => {
    const prompt = await loadAgentPrompt("tech-writer", { text: "  ", version: 0 }, { team: "Catalog" });

    assert.equal(prompt.version, "v17");
  });

  it("pulls in the framework stored in Settings instead of the file", async () => {
    const prompt = await loadAgentPrompt("autotest", { text: "", version: 0 }, { team: "Catalog" }, { text: "## How you work\nOur own way.", version: 2 });

    assert.match(prompt.version, /^v\d+\+framework\.ui-v2$/);
    assert.match(prompt.text, /^## How you work\nOur own way\./);
  });

  it("keeps the file's framework while none is stored", async () => {
    const prompt = await loadAgentPrompt("autotest", { text: "", version: 0 }, { team: "Catalog" }, { text: " ", version: 0 });

    assert.match(prompt.version, /\+framework\.v\d+$/);
  });

  it("gives an agent with neither the framework alone", async () => {
    const prompt = await loadAgentPrompt("made-in-the-ui", { text: "", version: 0 }, { team: "Catalog" });

    assert.match(prompt.version, /^none\+framework\./);
    assert.match(prompt.text, /How you work/);
  });
});
