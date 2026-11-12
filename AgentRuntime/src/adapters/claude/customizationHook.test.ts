import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { HookCallback, PreToolUseHookInput, PreToolUseHookSpecificOutput, SyncHookJSONOutput } from "@anthropic-ai/claude-agent-sdk";
import type { AgentRequest } from "../../models/AgentRequest";
import type { ShellHost } from "../../models/ShellHost";
import { RunAbort } from "../../RunAbort";
import { AgentShellEnv } from "../../shell/AgentShellEnv";
import { buildSdkOptions } from "./sdkOptions";
import { toolPolicyHook } from "./toolPolicyHook";

const WORKTREE = "/repo-cache/.worktrees/team/app/feature-1";
const allow = () => ({ allow: true as const });

function call(toolName: string): PreToolUseHookInput {
  return { hook_event_name: "PreToolUse", tool_name: toolName, tool_input: { skill: "x", prompt: "p" }, tool_use_id: "toolu_1", session_id: "s", transcript_path: "", cwd: WORKTREE };
}

async function decide(hook: HookCallback, input: PreToolUseHookInput): Promise<PreToolUseHookSpecificOutput | undefined> {
  const output = await hook(input, input.tool_use_id, { signal: new AbortController().signal }) as SyncHookJSONOutput;

  return output.hookSpecificOutput as PreToolUseHookSpecificOutput | undefined;
}

function hostWith(nested: () => Promise<string[]>): ShellHost {
  return { run: async () => ({ exitCode: 0, output: "" }), nestedCustomizations: nested };
}

describe("a .claude folder below the worktree's root", () => {
  it("stops a skill and a sub-agent from starting, naming the folder, because the CLI would load its hooks and commands", async () => {
    const hook = toolPolicyHook(allow, null, null, { host: hostWith(async () => [`${WORKTREE}/web/.claude`]) });

    for (const tool of ["Skill", "Agent", "Task"]) {
      const specific = await decide(hook, call(tool));

      assert.equal(specific?.permissionDecision, "deny", tool);
      assert.match(specific?.permissionDecisionReason ?? "", /web\/\.claude.*top-level \.claude/s, tool);
    }
  });

  it("lets a skill and a sub-agent start when there is none, and leaves every other tool alone without asking", async () => {
    let asked = 0;
    const hook = toolPolicyHook(allow, null, null, { host: hostWith(async () => { asked += 1; return []; }) });

    assert.equal((await decide(hook, call("Skill")))?.permissionDecision, undefined);
    assert.equal((await decide(hook, call("Read")))?.permissionDecision, undefined);
    assert.equal(asked, 1);
  });

  it("stops them when the look itself failed, and does not look for a host that cannot", async () => {
    const failing = toolPolicyHook(allow, null, null, { host: hostWith(async () => { throw new Error("sandbox gone"); }) });
    const plain = toolPolicyHook(allow, null, null, { host: { run: async () => ({ exitCode: 0, output: "" }) } });

    assert.equal((await decide(failing, call("Skill")))?.permissionDecision, "deny");
    assert.equal((await decide(plain, call("Skill")))?.permissionDecision, undefined);
  });
});

describe("a run's skills", () => {
  it("run no shell line of their own: disableSkillShellExecution is on", () => {
    const request: AgentRequest = { runId: "run-1", model: { provider: "anthropic", model: "claude-opus-5-5", effort: "high" }, systemPrompt: "s", firstMessage: "m", tools: [], limits: { maxTurns: 10, timeoutMs: 2000 } };
    const abort = new RunAbort(2000);
    const shellEnv = new AgentShellEnv();

    try {
      const options = buildSdkOptions(request, abort, { projectDir: WORKTREE, conversation: undefined, apiProxied: false, shellEnv });

      assert.equal((options.settings as { disableSkillShellExecution?: boolean }).disableSkillShellExecution, true);
    } finally {
      abort.dispose();
      shellEnv.dispose();
    }
  });
});
