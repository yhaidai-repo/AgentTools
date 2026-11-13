import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import type { HookCallback, PreToolUseHookInput } from "@anthropic-ai/claude-agent-sdk";
import type { AgentRequest } from "../../models/AgentRequest";
import { RunAbort } from "../../RunAbort";
import { AgentShellEnv } from "../../shell/AgentShellEnv";
import { RUNNER_SECRETS, ShellTestScratch } from "../../testSupport/shellTestScratch";
import { cleanShellCall } from "./cleanShellCall";
import { buildSdkOptions } from "./sdkOptions";

const PROJECT_DIR = "D:/host";
const scratches: ShellTestScratch[] = [];
const shells: AgentShellEnv[] = [];

function request(fields: Partial<AgentRequest> = {}): AgentRequest {
  return { runId: "run-1", model: { provider: "anthropic", model: "claude-opus-5-5", effort: "high" }, systemPrompt: "system", firstMessage: "hello", tools: [], limits: { maxTurns: 10, timeoutMs: 2000 }, ...fields };
}

function preToolUse(fields: Partial<PreToolUseHookInput> = {}): PreToolUseHookInput {
  return { hook_event_name: "PreToolUse", tool_name: "Bash", tool_input: { command: "git status" }, tool_use_id: "toolu_1", session_id: "s", transcript_path: "", cwd: "", ...fields };
}

function hookOf(fields: Partial<AgentRequest>, shellEnv: AgentShellEnv): HookCallback {
  const abort = new RunAbort(2000);

  try {
    const options = buildSdkOptions(request(fields), abort, { projectDir: PROJECT_DIR, conversation: undefined, apiProxied: false, shellEnv, shellLocal: true });

    return options.hooks?.PreToolUse?.[0].hooks[0] as HookCallback;
  } finally {
    abort.dispose();
  }
}

async function answer(hook: HookCallback, input: PreToolUseHookInput): Promise<{ permissionDecision?: string; permissionDecisionReason?: string; updatedInput?: Record<string, unknown> }> {
  const output = await hook(input, input.tool_use_id, { signal: new AbortController().signal });

  return (output as { hookSpecificOutput?: Record<string, never> }).hookSpecificOutput ?? {};
}

function shellEnv(): { scratch: ShellTestScratch; shell: AgentShellEnv } {
  const scratch = new ShellTestScratch();
  const shell = new AgentShellEnv({}, scratch.runnerEnv, scratch.folder("tmp"));

  scratches.push(scratch);
  shells.push(shell);

  return { scratch, shell };
}

afterEach(() => {
  shells.splice(0).forEach((shell) => shell.dispose());
  scratches.splice(0).forEach((scratch) => scratch.dispose());
});

describe("the hook's clean shell call", () => {
  const granted: Partial<AgentRequest> = { cwd: "D:/runs/run-1", capabilities: { readCode: true, editCode: true, shell: true } };

  it("lets an allowed shell command go on wrapped to run under the clean environment, with the call's other fields", async () => {
    const { shell } = shellEnv();
    const hook = hookOf(granted, shell);

    const decided = await answer(hook, preToolUse({ tool_input: { command: "git status", timeout: 5000, description: "status" } }));

    assert.equal(decided.permissionDecision, "allow");
    assert.match(String(decided.updatedInput?.command), /^env -i /);
    assert.match(String(decided.updatedInput?.command), /git status/);
    assert.equal(decided.updatedInput?.timeout, 5000);
    assert.equal(decided.updatedInput?.description, "status");
  });

  it("shows no secret of the runner to the wrapped command", () => {
    const { scratch, shell } = shellEnv();

    const decided = cleanShellCall(preToolUse({ tool_input: { command: "env" } }), shell);
    const updated = (decided?.hookSpecificOutput as unknown as { updatedInput: { command: string } }).updatedInput;
    const seen = scratch.run(updated.command, scratch.root);

    assert.equal(seen.status, 0);

    for (const [name, value] of Object.entries(RUNNER_SECRETS)) {
      assert.doesNotMatch(seen.stdout, new RegExp(name), name);
      assert.doesNotMatch(seen.stdout, new RegExp(value), name);
    }
  });

  it("denies a command the policy refuses, unwrapped", async () => {
    const hook = hookOf(granted, shellEnv().shell);

    const decided = await answer(hook, preToolUse({ tool_input: { command: "git push" } }));

    assert.equal(decided.permissionDecision, "deny");
    assert.equal(decided.updatedInput, undefined);
  });

  it("leaves a call of another tool as it is", async () => {
    const hook = hookOf(granted, shellEnv().shell);

    const decided = await answer(hook, preToolUse({ tool_name: "Read", tool_input: { file_path: "D:/runs/run-1/a.ts" } }));

    assert.deepEqual(decided, {});
  });

  it("wraps for a sub-agent's shell call as for the main agent's", async () => {
    const hook = hookOf(granted, shellEnv().shell);

    const decided = await answer(hook, preToolUse({ agent_id: "a09e", agent_type: "gsd-executor", tool_input: { command: "git log" } }));

    assert.match(String(decided.updatedInput?.command), /^env -i /);
  });

  it("makes no shell environment for a run without a shell", async () => {
    const hook = hookOf({ capabilities: { readCode: true, webAccess: true } }, shellEnv().shell);

    const decided = await answer(hook, preToolUse({ tool_input: { command: "ls" } }));

    assert.deepEqual(decided, {});
  });
});
