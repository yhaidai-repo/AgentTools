import type { HookCallback, HookCallbackMatcher, HookEvent, PreToolUseHookInput, SyncHookJSONOutput } from "@anthropic-ai/claude-agent-sdk";
import type { ShellRoute } from "../../models/ShellRoute";
import type { ToolPolicy } from "../../models/ToolPolicy";
import type { ToolPolicyCall } from "../../models/ToolPolicyCall";
import { nestedCustomizationDenial } from "./customizationHook";
import type { ShellHosting } from "./models/ShellHosting";
import { hostedShellCall, isShellCall, noHostDenial } from "./shellHostHook";
import { routedShellCall } from "./shellRouteHook";
import { toNeutralToolName } from "./toSdkTools";

// A routed command waits in the hook for its whole run (a sync, a restore and a build or test of up to ten minutes).
const ROUTE_TIMEOUT_SECONDS = 45 * 60;

// Sub-agents' tool calls never reach canUseTool (0 of 12 in the spike, 2026-10-28), but the PreToolUse hook sees every
// call, with the calling sub-agent's agent_id and agent_type. The hook denies a call, or lets an allowed one go on through the
// run's own permission rules. An allowed shell command never runs in the runner: the host's route (ShellRoute) runs a build or
// test with its package restore and log, the host (the run's sandbox) runs every other one, and either way the call goes on as a
// replay of the result. A run with no host has no shell.
// One hook does all of it, in that order: the SDK runs separate hooks side by side and lets any denial win.
export function toolPolicyHooks(policy: ToolPolicy, route: ShellRoute | null = null, hosting: ShellHosting = {}): Partial<Record<HookEvent, HookCallbackMatcher[]>> {
  const timeout = route || hosting.host ? { timeout: ROUTE_TIMEOUT_SECONDS } : {};

  return { PreToolUse: [{ hooks: [toolPolicyHook(policy, route, hosting)], ...timeout }] };
}

export function toolPolicyHook(policy: ToolPolicy, route: ShellRoute | null = null, hosting: ShellHosting = {}): HookCallback {
  return async (input, _toolUseId, options) => {
    if (input.hook_event_name !== "PreToolUse") {
      return {};
    }

    const decision = await policy(toPolicyCall(input));

    return decision.allow ? await nestedCustomizationDenial(input, hosting.host) ?? await allowedCall(input, route, hosting, options.signal) : denied(decision.reason);
  };
}

// An allowed shell call is run by the route or the host and replayed; without a host it is denied.
async function allowedCall(input: PreToolUseHookInput, route: ShellRoute | null, hosting: ShellHosting, signal: AbortSignal): Promise<SyncHookJSONOutput> {
  if (!isShellCall(input)) {
    return {};
  }

  const routed = await routedShellCall(input, route);

  if (routed) {
    return routed;
  }

  return hosting.host ? hostedShellCall(input, hosting.host, signal) : noHostDenial();
}

function toPolicyCall(input: PreToolUseHookInput): ToolPolicyCall {
  return {
    callId: input.tool_use_id,
    name: toNeutralToolName(input.tool_name),
    input: input.tool_input,
    taskId: input.agent_id ?? null,
    agentType: input.agent_id ? input.agent_type ?? null : null,
    ...(input.cwd ? { cwd: input.cwd } : {}),
  };
}

function denied(reason: string): SyncHookJSONOutput {
  return { hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "deny", permissionDecisionReason: reason } };
}
