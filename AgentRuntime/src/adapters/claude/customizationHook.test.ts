import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { HookCallback, PreToolUseHookInput, PreToolUseHookSpecificOutput, SyncHookJSONOutput } from "@anthropic-ai/claude-agent-sdk";
import type { AgentRequest } from "../../models/AgentRequest";
import type { CustomizationLook } from "../../models/CustomizationLook";
import type { ShellHost } from "../../models/ShellHost";
import { RunAbort } from "../../RunAbort";
import { buildSdkOptions } from "./sdkOptions";
import { toolPolicyHook } from "./toolPolicyHook";

const WORKTREE = "/repo-cache/.worktrees/team/app/feature-1";
const allow = () => ({ allow: true as const });
const NOTHING: CustomizationLook = { folders: [], processes: [] };

function call(toolName: string): PreToolUseHookInput {
  return { hook_event_name: "PreToolUse", tool_name: toolName, tool_input: { skill: "x", prompt: "p" }, tool_use_id: "toolu_1", session_id: "s", transcript_path: "", cwd: WORKTREE };
}

async function decide(hook: HookCallback, input: PreToolUseHookInput): Promise<PreToolUseHookSpecificOutput | undefined> {
  const output = await hook(input, input.tool_use_id, { signal: new AbortController().signal }) as SyncHookJSONOutput;

  return output.hookSpecificOutput as PreToolUseHookSpecificOutput | undefined;
}

function hostWith(look: () => Promise<CustomizationLook>): ShellHost {
  return { run: async () => ({ exitCode: 0, output: "" }), customizationLook: look };
}

describe("a .claude folder below the worktree's root or in the run's git dir", () => {
  it("stops a skill and a sub-agent from starting, naming the folder, because the CLI would load its hooks and commands", async () => {
    const hook = toolPolicyHook(allow, null, { host: hostWith(async () => ({ folders: [`${WORKTREE}/web/.claude`], processes: [] })) });

    for (const tool of ["Skill", "Agent", "Task"]) {
      const specific = await decide(hook, call(tool));

      assert.equal(specific?.permissionDecision, "deny", tool);
      assert.match(specific?.permissionDecisionReason ?? "", /web\/\.claude.*top-level \.claude/s, tool);
      assert.match(specific?.permissionDecisionReason ?? "", /tracks unchanged is allowed; this one differs from the start commit/, tool);
    }
  });

  it("lets a skill and a sub-agent start when there is none, and leaves every other tool alone without asking", async () => {
    let asked = 0;
    const hook = toolPolicyHook(allow, null, { host: hostWith(async () => { asked += 1; return NOTHING; }) });

    assert.equal((await decide(hook, call("Skill")))?.permissionDecision, undefined);
    assert.equal((await decide(hook, call("Read")))?.permissionDecision, undefined);
    assert.equal(asked, 1);
  });

  it("stops them when the look itself failed, and does not look for a host that cannot", async () => {
    const failing = toolPolicyHook(allow, null, { host: hostWith(async () => { throw new Error("sandbox gone"); }) });
    const plain = toolPolicyHook(allow, null, { host: { run: async () => ({ exitCode: 0, output: "" }) } });

    assert.equal((await decide(failing, call("Skill")))?.permissionDecision, "deny");
    assert.equal((await decide(plain, call("Skill")))?.permissionDecision, undefined);
  });

  it("looks at every call and remembers nothing: a folder written after an empty look stops the next call", async () => {
    let written = false;
    const hook = toolPolicyHook(allow, null, { host: hostWith(async () => (written ? { folders: [`${WORKTREE}/late/.claude`], processes: [] } : NOTHING)) });

    assert.equal((await decide(hook, call("Skill")))?.permissionDecision, undefined);

    written = true;

    const specific = await decide(hook, call("Skill"));

    assert.equal(specific?.permissionDecision, "deny");
    assert.match(specific?.permissionDecisionReason ?? "", /late\/\.claude/);
  });
});

describe("a process an earlier shell call left running", () => {
  it("stops a skill and a sub-agent from starting, naming the process, because it could write a skill folder right after the look", async () => {
    const hook = toolPolicyHook(allow, null, { host: hostWith(async () => ({ folders: [], processes: ["412 sh -c sleep 3; mkdir -p late/.claude"] })) });

    for (const tool of ["Skill", "Agent", "Task"]) {
      const specific = await decide(hook, call(tool));

      assert.equal(specific?.permissionDecision, "deny", tool);
      assert.match(specific?.permissionDecisionReason ?? "", /still running in the sandbox \(412 sh -c sleep 3/, tool);
    }
  });

  it("says how to end it, a background process's group included, and clips a long command line", async () => {
    const wrapper = `7 bash -c ${"x".repeat(400)}`;
    const hook = toolPolicyHook(allow, null, { host: hostWith(async () => ({ folders: [], processes: [wrapper] })) });
    const reason = (await decide(hook, call("Skill")))?.permissionDecisionReason ?? "";

    assert.match(reason, /kill <pid>/);
    assert.match(reason, /kill -- -\$\(cat \/workspace\/\.out\/bg-<n>\.pgid\)/);
    assert.ok(reason.includes("…"), "the wrapper's text is clipped");
    assert.ok(reason.length < 700, `${reason.length} characters`);
  });

  it("names a folder rather than a process when both are there, and stops them when the look failed", async () => {
    const both = toolPolicyHook(allow, null, { host: hostWith(async () => ({ folders: [`${WORKTREE}/web/.claude`], processes: ["412 sleep 3"] })) });
    const failing = toolPolicyHook(allow, null, { host: hostWith(async () => { throw new Error("sandbox gone"); }) });

    assert.match((await decide(both, call("Skill")))?.permissionDecisionReason ?? "", /folder exists/);
    assert.equal((await decide(failing, call("Read")))?.permissionDecision, undefined);
  });
});

describe("a run's skills", () => {
  it("run no shell line of their own: disableSkillShellExecution is on", async () => {
    const request: AgentRequest = { runId: "run-1", model: { provider: "anthropic", model: "claude-opus-5-5", effort: "high" }, systemPrompt: "s", firstMessage: "m", tools: [], limits: { maxTurns: 10, timeoutMs: 2000 } };
    const abort = new RunAbort(2000);

    try {
      const options = await buildSdkOptions(request, abort, { projectDir: WORKTREE, conversation: undefined, apiProxied: false });

      assert.equal((options.settings as { disableSkillShellExecution?: boolean }).disableSkillShellExecution, true);
    } finally {
      abort.dispose();
    }
  });
});
