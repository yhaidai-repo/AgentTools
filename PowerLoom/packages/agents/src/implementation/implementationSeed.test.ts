import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { ToolPolicyCall } from "@agenttools/runtime";
import { codeRulesFiles } from "../codeRules/codeRulesSkill";
import { NO_CODE_RULES } from "../codeRules/runCodeRules";
import { implementationBlock } from "./implementationBlock";
import { implementationModels, implementationSeed } from "./implementationSeed";
import { implementationPolicy } from "./implementationPolicy";
import { repoCommands } from "./prepareImplementation";
import { WORKTREE_SHELL_CONTRACT, WORKTREE_SHELL_SKILL_FILE } from "./worktreeShellContract";

const COMMANDS = { build: "dotnet build Shop.sln", test: "dotnet test Shop.sln" };
const RULES = { ...NO_CODE_RULES, matched: "### GR-003 Blank lines separate the steps" };

function call(name: string, input: unknown): ToolPolicyCall {
  return { callId: "c1", name, input, taskId: null, agentType: null };
}

describe("implementationSeed", () => {
  it("puts the run's executor and verifier models on GSD's execution sub-agents and Haiku on the mappers", () => {
    const overrides = implementationSeed({ executor: "claude-sonnet-5-5", verifier: "claude-opus-5-5" }, COMMANDS, "anthropic", NO_CODE_RULES).config.model_overrides as Record<string, string>;

    assert.equal(overrides["gsd-executor"], "claude-sonnet-5-5");
    assert.equal(overrides["gsd-code-fixer"], "claude-sonnet-5-5");
    assert.equal(overrides["gsd-verifier"], "claude-opus-5-5");
    assert.equal(overrides["gsd-code-reviewer"], "claude-opus-5-5");
    assert.equal(overrides["gsd-codebase-mapper"], "claude-haiku-5-5");
  });

  it("executes unattended in the run's worktree with docs out of commits and the repo's configured commands", () => {
    const config = implementationSeed(implementationModels(null, "anthropic"), COMMANDS, "anthropic", NO_CODE_RULES).config;

    assert.equal(config.mode, "yolo");
    assert.equal(config.commit_docs, false);
    assert.deepEqual(config.workflow, { auto_advance: false, text_mode: true, use_worktrees: false, verifier: true, build_command: "dotnet build Shop.sln", test_command: "dotnet test Shop.sln" });
  });

  it("leaves GSD's command defaults when the repo has none configured", () => {
    const seed = implementationSeed(implementationModels(null, "anthropic"), { build: null, test: null }, "anthropic", NO_CODE_RULES);

    assert.deepEqual(seed.config.workflow, { auto_advance: false, text_mode: true, use_worktrees: false, verifier: true });
  });

  it("gives GSD's executors and verifiers the worktree shell contract as a skill", () => {
    const seed = implementationSeed(implementationModels(null, "anthropic"), COMMANDS, "anthropic", NO_CODE_RULES);
    const skills = seed.config.agent_skills as Record<string, string[]>;

    assert.deepEqual(seed.files, [WORKTREE_SHELL_SKILL_FILE]);
    assert.deepEqual(skills["gsd-executor"], [".planning/skills/powerloom-worktree-shell"]);
    assert.deepEqual(skills["gsd-verifier"], [".planning/skills/powerloom-worktree-shell"]);
    assert.ok(WORKTREE_SHELL_SKILL_FILE.content.includes(WORKTREE_SHELL_CONTRACT));
  });

  it("gives the code rules to the sub-agents that plan, write, review or verify code, in a file the run can't write", () => {
    const seed = implementationSeed(implementationModels(null, "anthropic"), COMMANDS, "anthropic", RULES);
    const skills = seed.config.agent_skills as Record<string, string[]>;
    const withRules = [".planning/skills/powerloom-worktree-shell", ".claude/powerloom-skills/powerloom-code-rules"];

    assert.deepEqual(seed.files, [WORKTREE_SHELL_SKILL_FILE]);
    assert.deepEqual(seed.controlFiles, codeRulesFiles(RULES));

    for (const agent of ["gsd-planner", "gsd-plan-checker", "gsd-executor", "gsd-code-fixer", "gsd-debugger", "gsd-verifier", "gsd-code-reviewer", "gsd-integration-checker"]) {
      assert.deepEqual(skills[agent], withRules, agent);
    }

    assert.deepEqual(skills["gsd-codebase-mapper"], [".planning/skills/powerloom-worktree-shell"]);
  });
});

describe("implementationModels", () => {
  it("runs Opus 5.5 unless the task's data sets another executor or verifier", () => {
    assert.deepEqual(implementationModels(null, "anthropic"), { executor: "claude-opus-5-5", verifier: "claude-opus-5-5" });
    assert.deepEqual(implementationModels({ gsdModels: { executor: "claude-sonnet-5-5" } }, "anthropic"), { executor: "claude-sonnet-5-5", verifier: "claude-opus-5-5" });
    assert.deepEqual(implementationModels({ gsdModels: { executor: 7, verifier: "" } }, "anthropic"), { executor: "claude-opus-5-5", verifier: "claude-opus-5-5" });
  });

  it("runs the provider's strong model for a Codex run, and a gsdModels id still overrides a single role", () => {
    assert.deepEqual(implementationModels(null, "openai-codex"), { executor: "gpt-6.1-sol", verifier: "gpt-6.1-sol" });
    assert.deepEqual(implementationModels({ gsdModels: { verifier: "gpt-6-astra" } }, "openai-codex"), { executor: "gpt-6.1-sol", verifier: "gpt-6-astra" });
  });

  it("has no model for a provider without roles, so those sub-agents take the run's own", () => {
    assert.deepEqual(implementationModels(null, "other"), { executor: null, verifier: null });
    assert.deepEqual(implementationSeed(implementationModels(null, "other"), { build: null, test: null }, "other", NO_CODE_RULES).config.model_overrides, {});
  });
});

describe("implementationSeed models by provider", () => {
  it("puts Codex models on a Codex parent's sub-agents by role, none of them a Claude id", () => {
    const models = implementationModels({ gsdModels: { verifier: "gpt-6-astra" } }, "openai-codex");
    const overrides = implementationSeed(models, { build: null, test: null }, "openai-codex", NO_CODE_RULES).config.model_overrides as Record<string, string>;

    assert.equal(overrides["gsd-executor"], "gpt-6.1-sol");
    assert.equal(overrides["gsd-verifier"], "gpt-6-astra");
    assert.equal(overrides["gsd-codebase-mapper"], "gpt-6.1-sol");
    assert.ok(Object.values(overrides).every((model) => model.startsWith("gpt-")));
  });
});

describe("repoCommands", () => {
  it("finds the repo's commands by its catalogue name, whatever the case", () => {
    const settings = { repos: { "Shop API": { build: "dotnet build", test: "" } } };

    assert.deepEqual(repoCommands(settings, { name: "Shop-API", catalogName: "shop api" }), { build: "dotnet build", test: null });
    assert.deepEqual(repoCommands(settings, { name: "Other", catalogName: "Other" }), { build: null, test: null });
  });
});

describe("implementationBlock", () => {
  const workspace = { repo: { name: "shop", remoteUrl: "https://example.invalid/shop", defaultBranch: "main" }, branch: "powerloom/pbi-7", baseBranch: "main", gsd: true };

  it("tells an approved run where it builds and with which commands", () => {
    const block = implementationBlock({ handOver: { toPerson: true, nextSteps: [], personWaitsFor: null, refusedSteps: [], handedOn: new Map() }, subject: "PBI", outcome: { kind: "approved", reviewId: "HT-7-002", planVersion: 2 }, workspace, commands: { build: "dotnet build", test: null } });

    assert.match(block, /HT-7-002 approved plan v2/);
    assert.match(block, /Branch: powerloom\/pbi-7 \(from main\); commit locally only, never push\./);
    assert.match(block, /Build command: `dotnet build`\nTest command: none configured/);
    assert.ok(block.includes(WORKTREE_SHELL_CONTRACT));
  });

  it("names the stored mode and its steps, and reads a plan without one as large", () => {
    const prepared = { handOver: { toPerson: true, nextSteps: [], personWaitsFor: null, refusedSteps: [], handedOn: new Map() }, subject: "PBI" as const, outcome: { kind: "approved" as const, reviewId: "HT-7-002", planVersion: 2 }, workspace, commands: { build: "dotnet build", test: null } };
    const trivial = implementationBlock({ ...prepared, mode: { level: "trivial", reason: "one file, named symbol" } });
    const medium = implementationBlock({ ...prepared, mode: { level: "medium", reason: "four files", quickTask: ".planning/quick/1-header" } });
    const large = implementationBlock({ ...prepared, mode: { level: "large", reason: "a migration" } });
    const unstored = implementationBlock(prepared);

    assert.match(trivial, /\nMode: trivial — one file, named symbol\nTrivial: edit the files the plan names directly.*gsd-fast is allowed, not required.*write_implementation\./);
    assert.match(medium, /\nMode: medium — four files\nMedium: run the plan's quick task \(\.planning\/quick\/1-header\) with one gsd-executor.*one gsd-verifier.*one round/);
    assert.match(large, /\nMode: large — a migration\nLarge: build the plan with GSD's full path/);
    assert.match(unstored, /\nMode: large — the plan was saved before modes existed/);
    assert.doesNotMatch(trivial, /Medium:|Large:/);
  });

  it("names a task's plan by its stored version, not by a PBI reference", () => {
    const approved = implementationBlock({ handOver: { toPerson: true, nextSteps: [], personWaitsFor: null, refusedSteps: [], handedOn: new Map() }, subject: "task", outcome: { kind: "approved", reviewId: "HT-7-002", planVersion: 2 }, workspace: { ...workspace, branch: "powerloom/task-TT-001" }, commands: { build: null, test: null } });
    const replan = implementationBlock({ handOver: { toPerson: true, nextSteps: [], personWaitsFor: null, refusedSteps: [], handedOn: new Map() }, subject: "task", outcome: { kind: "replan", reviewId: null as never, reason: "the task changed", corrections: "plan again" }, workspace: null, commands: { build: null, test: null } });

    assert.match(approved, /HT-7-002 approved plan v2 \(the task's stored plan\): build it\./);
    assert.match(approved, /Branch: powerloom\/task-TT-001 \(from main\)/);
    assert.doesNotMatch(approved, /PBI-<id>/);
    assert.match(replan, /refers to the task and the plan \(the task's stored plan\)/);
  });

  it("sends a run with changes back to planning with the changes as written, and stops a blocked one", () => {
    const replan = implementationBlock({ handOver: { toPerson: true, nextSteps: [], personWaitsFor: null, refusedSteps: [], handedOn: new Map() }, subject: "PBI", outcome: { kind: "replan", reviewId: "HT-7-002", reason: "HT-7-002 asked for changes", corrections: "changes: archive after 30 days" }, workspace: null, commands: { build: null, test: null } });
    const blocked = implementationBlock({ handOver: { toPerson: true, nextSteps: [], personWaitsFor: null, refusedSteps: [], handedOn: new Map() }, subject: "PBI", outcome: { kind: "blocked", reason: "HT-7-002 was cancelled: the review never approved the plan." }, workspace: null, commands: { build: null, test: null } });

    assert.match(replan, /hand_off to `planning` with intent continue/);
    assert.match(replan, /Changes:\nchanges: archive after 30 days/);
    assert.match(blocked, /^<implementation outcome="blocked">\nHT-7-002 was cancelled/);
  });
});

describe("implementationPolicy", () => {
  it("lets the agent edit code and GSD's documents but not the run's config", async () => {
    const refused = await implementationPolicy(call("Write", { file_path: "D:/wt/shop/.planning/config.json" }));

    assert.deepEqual(await implementationPolicy(call("Edit", { file_path: "D:/wt/shop/src/Orders/OrderArchiver.cs" })), { allow: true });
    assert.deepEqual(await implementationPolicy(call("Write", { file_path: ".planning/phases/01-x/01-UAT.md" })), { allow: true });
    assert.equal(refused.allow, false);
  });

  it("refuses GSD's ship step and lets its other commands run", async () => {
    const refused = await implementationPolicy(call("Skill", { skill: "gsd-ship", args: "1" }));

    assert.equal(refused.allow, false);
    assert.match((refused as { reason: string }).reason, /never pushes or opens a pull request/);
    assert.deepEqual(await implementationPolicy(call("Skill", { skill: "gsd-execute-phase", args: "1" })), { allow: true });
  });

  it("refuses GSD's ship step to a run without the Skill tool: its skill file and workflow", async () => {
    for (const [name, input] of [
      ["Read", { file_path: ".codex/skills/gsd-ship/SKILL.md" }],
      ["Read", { file_path: ".claude/skills/gsd-ship/SKILL.md" }],
      ["Read", { file_path: ".codex/gsd-core/workflows/ship.md" }],
      ["Bash", { command: "cat .codex/skills/gsd-ship/SKILL.md" }],
    ] as const) {
      assert.equal((await implementationPolicy(call(name, input))).allow, false, JSON.stringify(input));
    }

    assert.deepEqual(await implementationPolicy(call("Read", { file_path: ".codex/skills/gsd-execute-phase/SKILL.md" })), { allow: true });
    assert.deepEqual(await implementationPolicy(call("Read", { file_path: "docs/shipping.md" })), { allow: true });
  });

  it("refuses the ship skill and workflow named by a glob, and lets other globs run", async () => {
    for (const command of ["cat .codex/skills/gsd-sh*/SKILL.md", "cat .claude/skills/gsd-s?ip/SKILL.md", "cat .codex/skills/*/SKILL.md", "cat .codex/skills/gsd-[s]hip/SKILL.md", "cat .codex/gsd-core/workflows/s*.md"]) {
      assert.equal((await implementationPolicy(call("Bash", { command }))).allow, false, command);
    }

    assert.equal((await implementationPolicy(call("Read", { file_path: ".codex/skills/gsd-sh*/SKILL.md" }))).allow, false);

    for (const command of ["cat .codex/skills/gsd-plan*/SKILL.md", "cat .codex/skills/gsd-exec?te-phase/SKILL.md", "cat .codex/gsd-core/workflows/plan*.md", "grep -rn ship src/*.ts", "ls .codex/skills/gsd-*", "grep -l ship .codex/skills/*/SKILL.md"]) {
      assert.deepEqual(await implementationPolicy(call("Bash", { command })), { allow: true }, command);
    }
  });
});
