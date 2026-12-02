import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { ToolPolicyCall } from "@agenttools/runtime";
import { implementationModePolicy } from "./implementationModePolicy";

let nextId = 0;

function call(name: string, input: unknown): ToolPolicyCall {
  nextId += 1;

  return { callId: `c${nextId}`, name, input, taskId: null, agentType: null };
}

function subAgent(type: string): ToolPolicyCall {
  return call("Agent", { subagent_type: type, description: "Do the work" });
}

async function reasonOf(policy: ReturnType<typeof implementationModePolicy>, one: ToolPolicyCall): Promise<string> {
  const decision = await policy(one);

  return decision.allow ? "" : decision.reason;
}

describe("implementationModePolicy trivial", () => {
  const policy = implementationModePolicy("trivial");

  it("refuses every sub-agent and GSD's execute, verify and quick steps, also by their skill file or workflow", async () => {
    const refused = [
      subAgent("gsd-executor"),
      call("Skill", { skill: "gsd-quick", args: "fix the header" }),
      call("Skill", { skill: "gsd:gsd-execute-phase", args: "1" }),
      call("Skill", { skill: "gsd-verify-work" }),
      call("Read", { file_path: ".codex/skills/gsd-quick/SKILL.md" }),
      call("Bash", { command: "cat .codex/gsd-core/workflows/execute-phase.md" }),
    ];

    for (const one of refused) {
      assert.equal((await policy(one)).allow, false, JSON.stringify(one.input));
    }
  });

  it("tells the agent what to do instead", async () => {
    assert.match(await reasonOf(policy, call("Skill", { skill: "gsd-execute-phase" })), /execute-phase step is not used for a trivial change.*edit the files the plan names directly.*write_implementation/);
    assert.match(await reasonOf(policy, subAgent("gsd-verifier")), /Agent was blocked: this is a trivial change/);
  });

  it("lets the agent edit, commit, read the quick plan and use gsd-fast", async () => {
    const allowed = [call("Edit", { file_path: "src/Csv/ToCsv.ts" }), call("Bash", { command: "git commit -am fix" }), call("Skill", { skill: "gsd-fast", args: "header row" }), call("Read", { file_path: ".planning/quick/1-header/1-PLAN.md" })];

    for (const one of allowed) {
      assert.deepEqual(await policy(one), { allow: true });
    }
  });
});

describe("implementationModePolicy medium", () => {
  it("refuses GSD's quick, execute-phase, plan-phase and new-project steps and tells what to do instead", async () => {
    const policy = implementationModePolicy("medium");

    for (const skill of ["gsd-quick", "gsd-execute-phase", "gsd:gsd-plan-phase", "gsd-new-project"]) {
      assert.equal((await policy(call("Skill", { skill }))).allow, false, skill);
    }

    assert.equal((await policy(call("Read", { file_path: ".codex/skills/gsd-plan-phase/SKILL.md" }))).allow, false);
    assert.match(await reasonOf(policy, call("Skill", { skill: "gsd-quick" })), /quick step is not used for a medium change.*one gsd-executor.*one gsd-verifier/);
  });

  it("lets the executor, verifier, reviewer and fixer run and the rest of the run go on", async () => {
    const policy = implementationModePolicy("medium");

    for (const type of ["gsd-executor", "gsd-verifier", "gsd-code-reviewer", "gsd-code-fixer"]) {
      assert.deepEqual(await policy(subAgent(type)), { allow: true }, type);
    }

    assert.deepEqual(await policy(call("Skill", { skill: "gsd-verify-work" })), { allow: true });
    assert.deepEqual(await policy(call("Edit", { file_path: "src/Orders/OrderArchiver.cs" })), { allow: true });
  });

  it("refuses any other sub-agent, also one without a type", async () => {
    const policy = implementationModePolicy("medium");

    for (const other of [subAgent("gsd-planner"), subAgent("general-purpose"), call("Agent", { description: "Explore" })]) {
      assert.equal((await policy(other)).allow, false);
      assert.match(await reasonOf(policy, other), /uses only gsd-executor, gsd-verifier, gsd-code-reviewer, gsd-code-fixer as sub-agents/);
    }
  });

  it("allows two executors and refuses the third, counting a repeated call once", async () => {
    const policy = implementationModePolicy("medium");
    const first = subAgent("gsd-executor");

    assert.deepEqual(await policy(first), { allow: true });
    assert.deepEqual(await policy(first), { allow: true });
    assert.deepEqual(await policy(subAgent("gsd-executor")), { allow: true });
    assert.match(await reasonOf(policy, subAgent("gsd-executor")), /at most 2 times/);
    assert.deepEqual(await policy(subAgent("gsd-verifier")), { allow: true });
  });

  it("counts executors per run, so a new run starts again at none", async () => {
    const run = implementationModePolicy("medium");

    await run(subAgent("gsd-executor"));
    await run(subAgent("gsd-executor"));

    assert.deepEqual(await implementationModePolicy("medium")(subAgent("gsd-executor")), { allow: true });
  });
});

describe("implementationModePolicy large", () => {
  it("adds no rule: every GSD step and sub-agent is left to the shared policy", async () => {
    const policy = implementationModePolicy("large");

    for (const one of [subAgent("gsd-executor"), subAgent("general-purpose"), call("Skill", { skill: "gsd-execute-phase" }), call("Skill", { skill: "gsd-quick" })]) {
      assert.deepEqual(await policy(one), { allow: true });
    }
  });
});
