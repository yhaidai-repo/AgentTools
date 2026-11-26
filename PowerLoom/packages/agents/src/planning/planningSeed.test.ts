import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { ToolPolicyCall } from "@agenttools/runtime";
import { planningDocsOnly } from "./planningDocsOnly";
import { PBI_CONTEXT_FILE, PLANNING_SHELL_SKILL_FILE, planningSeed } from "./planningSeed";
import { workWorkspace, workspaceBlock } from "./planningWorkspace";
import type { WorkTarget } from "../work/models/WorkTarget";
import { WORKTREE_SHELL_CONTRACT, WORKTREE_SHELL_SKILL_FILE } from "../implementation/worktreeShellContract";

const NO_COMMANDS = { build: null, test: null };

function call(name: string, input: unknown): ToolPolicyCall {
  return { callId: "c1", name, input, taskId: null, agentType: null };
}

describe("planningSeed", () => {
  it("puts the decided models on GSD's sub-agents: Opus where the plan is made and checked, Haiku for the fan-out", () => {
    const overrides = planningSeed("ctx", NO_COMMANDS, "anthropic").config.model_overrides as Record<string, string>;

    assert.equal(overrides["gsd-planner"], "claude-opus-5-5");
    assert.equal(overrides["gsd-plan-checker"], "claude-opus-5-5");
    assert.equal(overrides["gsd-codebase-mapper"], "claude-haiku-5-5");
    assert.equal(overrides["gsd-pattern-mapper"], "claude-haiku-5-5");
    assert.equal(overrides["gsd-phase-researcher"], "claude-haiku-5-5");
  });

  it("puts Codex models on a Codex parent's sub-agents by role, none of them a Claude id", () => {
    const overrides = planningSeed("ctx", NO_COMMANDS, "openai-codex").config.model_overrides as Record<string, string>;

    assert.equal(overrides["gsd-planner"], "gpt-6.1-sol");
    assert.equal(overrides["gsd-codebase-mapper"], "gpt-6.1-sol");
    assert.ok(Object.values(overrides).every((model) => model.startsWith("gpt-")));
  });

  it("leaves the sub-agents' models out for a provider without roles", () => {
    assert.deepEqual(planningSeed("ctx", NO_COMMANDS, "other").config.model_overrides, {});
  });

  it("keeps planning docs out of commits, checks plans and never advances into execution", () => {
    const config = planningSeed("ctx", NO_COMMANDS, "anthropic").config;

    assert.equal(config.commit_docs, false);
    assert.deepEqual(config.workflow, { research: true, plan_check: true, auto_advance: false, text_mode: true, skip_discuss: false });
  });

  it("gives GSD the repo's configured build and test commands, so its planner grounds verify steps on them", () => {
    const workflow = planningSeed("ctx", { build: "dotnet build Shop.sln", test: null }, "anthropic").config.workflow as Record<string, unknown>;

    assert.equal(workflow.build_command, "dotnet build Shop.sln");
    assert.equal(workflow.test_command, undefined);
    assert.equal(workflow.plan_check, true);
  });

  it("writes the PBI context as the file GSD starts from, and the planning shell contract as a skill", () => {
    assert.deepEqual(planningSeed("# PBI-1\nArchive orders.", NO_COMMANDS, "anthropic").files, [{ path: PBI_CONTEXT_FILE, content: "# PBI-1\nArchive orders." }, PLANNING_SHELL_SKILL_FILE]);
  });

  it("gives GSD's planning sub-agents the worktree shell contract through agent_skills", () => {
    const skills = planningSeed("ctx", NO_COMMANDS, "anthropic").config.agent_skills as Record<string, string[]>;

    assert.deepEqual(skills["gsd-planner"], [".planning/skills/powerloom-worktree-shell"]);
    assert.deepEqual(skills["gsd-codebase-mapper"], [".planning/skills/powerloom-worktree-shell"]);
    assert.equal(WORKTREE_SHELL_SKILL_FILE.path, "skills/powerloom-worktree-shell/SKILL.md");
    assert.ok(WORKTREE_SHELL_SKILL_FILE.content.includes(WORKTREE_SHELL_CONTRACT));
    assert.equal(PLANNING_SHELL_SKILL_FILE.path, WORKTREE_SHELL_SKILL_FILE.path);
    assert.ok(PLANNING_SHELL_SKILL_FILE.content.startsWith(WORKTREE_SHELL_SKILL_FILE.content));
    assert.match(PLANNING_SHELL_SKILL_FILE.content, /In a planning run, build tools .* are refused/);
  });
});

describe("workWorkspace", () => {
  it("opens the work's branch for planning and implementation, following it to the remote's tip once it is pushed", () => {
    const repo = { name: "shop", remoteUrl: "https://example.invalid/shop", defaultBranch: "main" };
    const target = { kind: "pbi", pbi: { adoId: 41 }, branch: "improvement/41-totals" } as unknown as WorkTarget;

    const workspace = workWorkspace(repo, target, planningSeed("ctx", NO_COMMANDS, "anthropic"), "main");

    assert.equal(workspace.branch, "improvement/41-totals");
    assert.equal(workspace.baseBranch, "main");
    assert.equal(workspace.followsPushedBranch, true);
  });

  it("starts the branch from the base it is given (workBaseBranch)", () => {
    const repo = { name: "pvs", remoteUrl: "https://example.invalid/pvs", defaultBranch: "development" };
    const target = { kind: "pbi", pbi: { adoId: 41 }, branch: "bugfix/41-fix" } as unknown as WorkTarget;

    assert.equal(workWorkspace(repo, target, planningSeed("ctx", NO_COMMANDS, "anthropic"), "Production/7.267").baseBranch, "Production/7.267");
  });
});

describe("workspaceBlock", () => {
  it("names the repo and branch, or tells the agent there is nothing to plan in", () => {
    const block = workspaceBlock({ repo: { name: "shop", remoteUrl: "https://example.invalid/shop", defaultBranch: "main" }, branch: "powerloom/pbi-41", baseBranch: "main", gsd: true });

    assert.match(block, /Repo: shop\nBranch: powerloom\/pbi-41 \(from main\)/);
    assert.ok(block.includes(WORKTREE_SHELL_CONTRACT));
    assert.match(workspaceBlock(null), /no enabled repo/);
  });

  it("tells the agent PowerLoom asked a person for a hot-fix's base and the run ends blocked, asking nothing itself", () => {
    const block = workspaceBlock(null, "PBI", { kind: "base-question", reason: "PBI-41 is a hot-fix, and no answered question names the branch it is built from." }, "Q-41-006");

    assert.match(block, /PBI-41 is a hot-fix/);
    assert.match(block, /PowerLoom asked a person in Q-41-006/);
    assert.match(block, /hand off no other question about the base/);
    assert.match(block, /Never record a base as an assumption/);
  });

  it("tells the agent to end the run blocked when the PBI's pull request comes from another branch", () => {
    const block = workspaceBlock(null, "PBI", { kind: "pull-request", reason: "The work branch feature/41-fix isn't the source branch of PR 6491." });

    assert.match(block, /PR 6491/);
    assert.match(block, /write_result, status blocked/);
  });
});

describe("planningDocsOnly", () => {
  it("lets GSD write its documents under .planning", async () => {
    assert.deepEqual(await planningDocsOnly(call("Write", { file_path: "D:/wt/shop/.planning/phases/01-x/01-01-PLAN.md" })), { allow: true });
    assert.deepEqual(await planningDocsOnly(call("Edit", { file_path: ".planning\\STATE.md" })), { allow: true });
  });

  it("refuses an edit of code, a sub-agent's too", async () => {
    const decision = await planningDocsOnly({ ...call("Edit", { file_path: "D:/wt/shop/src/Orders/OrderArchiver.cs" }), taskId: "t1", agentType: "gsd-planner" });

    assert.equal(decision.allow, false);
    assert.match((decision as { reason: string }).reason, /read-only on code/);
  });

  it("leaves reads and other tools to the runtime's own guards", async () => {
    assert.deepEqual(await planningDocsOnly(call("Read", { file_path: "D:/wt/shop/src/Orders/OrderArchiver.cs" })), { allow: true });
    assert.deepEqual(await planningDocsOnly(call("Bash", { command: "git status" })), { allow: true });
  });
});
