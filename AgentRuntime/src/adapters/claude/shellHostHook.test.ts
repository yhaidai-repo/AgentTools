import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import type { HookCallback, PreToolUseHookInput, PreToolUseHookSpecificOutput, SyncHookJSONOutput } from "@anthropic-ai/claude-agent-sdk";
import type { AgentRequest } from "../../models/AgentRequest";
import type { ShellHost } from "../../models/ShellHost";
import type { ShellHostCall } from "../../models/ShellHostCall";
import { RunAbort } from "../../RunAbort";
import { AgentShellEnv } from "../../shell/AgentShellEnv";
import { buildSdkOptions } from "./sdkOptions";
import { NO_HOST_REASON } from "./shellHostHook";
import { toolPolicyHook } from "./toolPolicyHook";

const WORKTREE = "/repo-cache/.worktrees/team/app/feature-1";
const allow = () => ({ allow: true as const });

function preToolUse(fields: Partial<PreToolUseHookInput> = {}): PreToolUseHookInput {
  return { hook_event_name: "PreToolUse", tool_name: "Bash", tool_input: { command: "git status" }, tool_use_id: "toolu_7", session_id: "s", transcript_path: "", cwd: WORKTREE, ...fields };
}

async function decide(hook: HookCallback, input: PreToolUseHookInput): Promise<PreToolUseHookSpecificOutput> {
  const output = await hook(input, input.tool_use_id, { signal: new AbortController().signal }) as SyncHookJSONOutput;

  return output.hookSpecificOutput as PreToolUseHookSpecificOutput;
}

// A host that records the calls it gets and answers each with `answer`.
class RecordingHost implements ShellHost {
  readonly calls: ShellHostCall[] = [];

  constructor(private readonly answer: () => Promise<{ exitCode: number; output: string; folder?: string }> = async () => ({ exitCode: 0, output: "ran" })) {}

  run(call: ShellHostCall) {
    this.calls.push(call);

    return this.answer();
  }
}

function replayedOutput(command: string): string {
  return readFileSync(/^cat -- '([^']+)'/.exec(command)?.[1] ?? "", "utf8");
}

describe("a shell host in the tool policy hook", () => {
  it("runs an allowed shell call in the host and replays its output, exit code and folder as the call's own command", async () => {
    const host = new RecordingHost(async () => ({ exitCode: 2, output: "hello from the sandbox", folder: `${WORKTREE}/src` }));
    const specific = await decide(toolPolicyHook(allow, null, null, { host }), preToolUse({ tool_input: { command: "ls", timeout: 5000 } }));
    const command = String(specific.updatedInput?.command);

    assert.equal(specific.permissionDecision, "allow");
    assert.equal(replayedOutput(command), "hello from the sandbox");
    assert.match(command, new RegExp(`cd -- '${WORKTREE}/src' 2>/dev/null; exit 2$`));
    assert.deepEqual(host.calls.map(({ command: ran, cwd, timeoutMs, callId, background }) => ({ ran, cwd, timeoutMs, callId, background })), [{ ran: "ls", cwd: WORKTREE, timeoutMs: 5000, callId: "toolu_7", background: false }]);
  });

  it("asks the host only after the policy allowed the call, and never for a denied one", async () => {
    const host = new RecordingHost();
    const specific = await decide(toolPolicyHook(() => ({ allow: false, reason: "make is not allowed" }), null, null, { host }), preToolUse({ tool_input: { command: "make" } }));

    assert.equal(specific.permissionDecision, "deny");
    assert.deepEqual(host.calls, []);
  });

  it("sends a sub-agent's shell call to the host too", async () => {
    const host = new RecordingHost();

    await decide(toolPolicyHook(allow, null, null, { host }), preToolUse({ agent_id: "agent-1", agent_type: "gsd-executor" }));

    assert.equal(host.calls.length, 1);
  });

  it("leaves every other tool to the policy alone", async () => {
    const host = new RecordingHost();
    const output = await toolPolicyHook(allow, null, null, { host })(preToolUse({ tool_name: "Read", tool_input: { file_path: "a.cs" } }), "toolu_7", { signal: new AbortController().signal });

    assert.deepEqual(output, {});
    assert.deepEqual(host.calls, []);
  });

  it("denies a call whose host failed, so it never runs in the runner's shell", async () => {
    const host = new RecordingHost(async () => { throw new Error("the sandbox service doesn't answer"); });
    const specific = await decide(toolPolicyHook(allow, null, null, { host }), preToolUse());

    assert.equal(specific.permissionDecision, "deny");
    assert.match(specific.permissionDecisionReason ?? "", /could not run in the run's sandbox \(the sandbox service doesn't answer\)/);
  });

  it("passes a background call to the host and hands the CLI a plain foreground command", async () => {
    const host = new RecordingHost(async () => ({ exitCode: 0, output: "started bg-1" }));
    const specific = await decide(toolPolicyHook(allow, null, null, { host }), preToolUse({ tool_input: { command: "npm run dev", run_in_background: true } }));

    assert.equal(host.calls[0].background, true);
    assert.equal(specific.updatedInput?.run_in_background, false);
    assert.equal(replayedOutput(String(specific.updatedInput?.command)), "started bg-1");
  });

  it("gives the host the run's abort signal", async () => {
    const host = new RecordingHost();
    const controller = new AbortController();

    await toolPolicyHook(allow, null, null, { host })(preToolUse(), "toolu_7", { signal: controller.signal });

    assert.equal(host.calls[0].signal, controller.signal);
  });
});

describe("a run with the shell grant and no host", () => {
  it("has no shell: the call is denied with the reason, and nothing is rewritten for the runner's shell", async () => {
    const specific = await decide(toolPolicyHook(allow, null, new AgentShellEnv(), { required: true }), preToolUse());

    assert.equal(specific.permissionDecision, "deny");
    assert.equal(specific.permissionDecisionReason, NO_HOST_REASON);
    assert.equal(specific.updatedInput, undefined);
  });

  it("still lets the policy's other tools through", async () => {
    const output = await toolPolicyHook(allow, null, null, { required: true })(preToolUse({ tool_name: "Grep", tool_input: { pattern: "x" } }), "toolu_7", { signal: new AbortController().signal });

    assert.deepEqual(output, {});
  });

  it("is told by its options to fail closed, to use the runner's shell only on the local switch, and to use a host when it has one", async () => {
    const request: AgentRequest = { runId: "run-1", model: { provider: "anthropic", model: "claude-opus-5-5", effort: "high" }, systemPrompt: "system", firstMessage: "hello", tools: [], limits: { maxTurns: 10, timeoutMs: 2000 }, capabilities: { shell: true } };
    const abort = new RunAbort(2000);
    const shellEnv = new AgentShellEnv();
    const hookOf = (fields: Partial<AgentRequest>, local = false) => buildSdkOptions({ ...request, ...fields }, abort, { projectDir: WORKTREE, conversation: undefined, apiProxied: false, shellEnv, shellLocal: local }).hooks?.PreToolUse?.[0].hooks[0] as HookCallback;

    try {
      const closed = await decide(hookOf({}), preToolUse());
      const local = await decide(hookOf({}, true), preToolUse());
      const hosted = await decide(hookOf({ shellHost: new RecordingHost() }), preToolUse());

      assert.equal(closed.permissionDecisionReason, NO_HOST_REASON);
      assert.match(String(local.updatedInput?.command), /^env -i /);
      assert.match(String(hosted.updatedInput?.command), /^cat -- /);
      assert.ok((buildSdkOptions({ ...request, shellHost: new RecordingHost() }, abort, { projectDir: WORKTREE, conversation: undefined, apiProxied: false, shellEnv }).hooks?.PreToolUse?.[0].timeout ?? 0) >= 30 * 60);
      assert.equal(buildSdkOptions(request, abort, { projectDir: WORKTREE, conversation: undefined, apiProxied: false, shellEnv }).strictMcpConfig, true);
    } finally {
      abort.dispose();
      shellEnv.dispose();
    }
  });
});
