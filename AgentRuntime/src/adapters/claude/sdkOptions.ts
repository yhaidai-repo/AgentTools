import type { CanUseTool, Options, Settings } from "@anthropic-ai/claude-agent-sdk";
import type { AgentRequest } from "../../models/AgentRequest";
import type { ShellRoute } from "../../models/ShellRoute";
import type { ToolPolicy } from "../../models/ToolPolicy";
import type { RunAbort } from "../../RunAbort";
import { allPolicies } from "./allPolicies";
import { autoAllowedBuiltInTools, builtInTools, permissionMode, projectSkillTools, writesUnattended } from "./builtInTools";
import { childEnv } from "./childEnv";
import type { SdkOptionsHost } from "./models/SdkOptionsHost";
import { secretsGuardFor } from "./secretsGuard";
import { TOOL_SERVER_NAME, createToolServer, sdkToolNamer, sdkToolNames, withSdkToolNaming } from "./toSdkTools";
import { cliSpawner } from "./spawnCli";
import { realPathGuard } from "./realPathGuard";
import type { ShellHosting } from "./models/ShellHosting";
import { toolPolicyHooks } from "./toolPolicyHook";
import { workspaceGuard } from "./workspaceGuard";

const NO_ATTRIBUTION = { commit: "", pr: "", sessionUrl: false } as const;
const CLIENT_APP = "agenttools-runtime/1.0";

// The SDK ends a run ten minutes after a turn's result unless the agent goes idle, and cancels everything still running:
// an orchestrator that ends its turn to wait for a background sub-agent (GSD's planner) lost every later call that way
// (pilot run 4364, 2026-10-29). The run's own timeout bounds that wait instead.
const BACKGROUND_WAIT_VARIABLE = "CLAUDE_CODE_PRINT_BG_WAIT_CEILING_MS";

// Early compaction (user decision 2026-11-29): GSD sub-agents grew to 400-717K tokens in the models' 1M window and re-read
// all of it on every call. The CLI keeps 33K of the window free (20K for the answer, 13K of margin), so the main agent and
// every sub-agent compact at about 267K tokens. A model with a smaller window keeps its own.
const AUTO_COMPACT_WINDOW_VARIABLE = "CLAUDE_CODE_AUTO_COMPACT_WINDOW";
export const AUTO_COMPACT_WINDOW_TOKENS = 300_000;

// Every Claude Code built-in tool and setting source is off unless the request asks for it: the agent sees only the
// request's tools, so it behaves the same as on any other adapter.
// Auto-memory stays off: in a linked worktree it pointed at the main checkout's memory, the user's own (spike 2026-10-28).
export async function buildSdkOptions(request: AgentRequest, abort: RunAbort, host: SdkOptionsHost): Promise<Options> {
  const cwd = request.cwd ?? host.projectDir;

  return {
    model: request.model.model,
    effort: request.model.effort,
    systemPrompt: withSdkToolNaming(sdkToolNamer(request.tools)(request.systemPrompt), request.tools),
    maxTurns: request.limits.maxTurns,
    abortController: abort.controller,
    tools: [...builtInTools(request.capabilities), ...projectSkillTools(request.settingSources, request.extensions)],
    mcpServers: { [TOOL_SERVER_NAME]: await createToolServer(request.tools, host.toolReports) },
    allowedTools: [...sdkToolNames(request.tools), ...autoAllowedBuiltInTools(request.capabilities), ...projectSkillTools(request.settingSources, request.extensions)],
    permissionMode: permissionMode(request.capabilities),
    cwd,
    settingSources: request.settingSources ?? [],
    settings: runnerSettings(request),
    ...extensionOptions(request),
    env: runEnv(request, host),
    canUseTool: unattendedPermission,
    strictMcpConfig: true,
    ...cliProcessOptions(),
    ...policyOptions(toolPolicies(request, cwd, host), request.shellRoute ?? null, hostingOf(request)),
    ...conversationOptions(host),
  };
}

// The runner's own settings (GSD's allowed hooks) come first, so nothing in them can switch the rest off.
function runnerSettings(request: AgentRequest): Settings {
  return {
    ...request.extensions?.settings,
    // The person who reviews the branch owns its commits and pull requests: no Co-Authored-By trailer.
    attribution: NO_ATTRIBUTION,
    autoMemoryEnabled: false,
    // No skill or custom command runs a shell line of its own (`!command`): a skill file can be written by the agent's sandbox.
    disableSkillShellExecution: true,
  };
}

// Sub-agents run inside the CLI's process, so what is set here holds for them too.
function runEnv(request: AgentRequest, host: SdkOptionsHost): Record<string, string | undefined> {
  return { ...childEnv(process.env, CLIENT_APP, host.apiProxied), ...request.env, ...runnerVariables(request, host) };
}

// Set over the request's own variables: no run switches them.
function runnerVariables(request: AgentRequest, host: SdkOptionsHost): Record<string, string | undefined> {
  return {
    [BACKGROUND_WAIT_VARIABLE]: String(request.limits.timeoutMs),
    [AUTO_COMPACT_WINDOW_VARIABLE]: host.resumesAfterCompactionStop ? undefined : String(AUTO_COMPACT_WINDOW_TOKENS),
  };
}

// No one answers a permission prompt in an unattended run. Without this callback the SDK fails the prompt and the agent
// reads "The user doesn't want to take this action right now. STOP…", which it takes as an order to stop the whole run.
const unattendedPermission: CanUseTool = async (toolName, _input, options) => {
  const reason = options.decisionReason ? ` (${options.decisionReason})` : "";

  return { behavior: "deny", message: `${toolName} needs a permission this unattended run cannot grant${reason}. Carry on with the tools and files the run allows; do not stop.` };
};

// A run with built-in tools always gets the secrets guard, one that writes also the guard of its folder; the
// request's own policy comes on top of them, never instead.
function toolPolicies(request: AgentRequest, cwd: string, host: SdkOptionsHost): ToolPolicy[] {
  const hasBuiltInTools = builtInTools(request.capabilities).length > 0;
  const guards = [
    ...(hasBuiltInTools ? [secretsGuardFor({ configDir: runEnv(request, host).CLAUDE_CONFIG_DIR, sessionId: host.conversation?.id })] : []),
    ...(hasBuiltInTools && request.cwd ? [realPathGuard(cwd)] : []),
    ...(writesUnattended(request.capabilities) ? [workspaceGuard(cwd)] : []),
    ...(request.capabilities?.subAgents && host.subAgentPolicy ? [host.subAgentPolicy] : []),
  ];

  return request.toolPolicy ? [...guards, request.toolPolicy] : guards;
}

// The plugins and sub-agents the runner gives the run; a run with them loads nothing of the kind from its folder (the request has no project setting source).
function extensionOptions(request: AgentRequest): Partial<Options> {
  const extensions = request.extensions;

  if (!extensions) {
    return {};
  }

  return { plugins: extensions.plugins.map((path) => ({ type: "local" as const, path })), agents: extensions.agents, skills: extensions.skills };
}

// The CLI runs as the sandbox's user where the runner is root (see cliSpawner).
function cliProcessOptions(): Partial<Options> {
  const spawnClaudeCodeProcess = cliSpawner();

  return spawnClaudeCodeProcess ? { spawnClaudeCodeProcess } : {};
}

// A shell route or host needs the hook even for a run with no policy: it hands the commands over there.
function policyOptions(policies: ToolPolicy[], route: ShellRoute | null, hosting: ShellHosting): Partial<Options> {
  return policies.length > 0 || route || hosting.host || hosting.required ? { hooks: toolPolicyHooks(allPolicies(policies), route, hosting) } : {};
}

// Every shell command of a run goes to its host (the sandbox). A run with the shell grant and no host gets no shell: the runner
// never runs an agent's command.
function hostingOf(request: AgentRequest): ShellHosting {
  return { host: request.shellHost ?? null, required: request.capabilities?.shell === true && !request.shellHost };
}

// A continued conversation is forked into the run's own id, so the earlier run's transcript stays as it was. A run
// resumed after a compaction stop carries on in its own.
function conversationOptions({ conversation, resumesAfterCompactionStop }: SdkOptionsHost): Partial<Options> {
  if (!conversation) {
    return { persistSession: false };
  }

  if (resumesAfterCompactionStop) {
    return { persistSession: true, resume: conversation.id };
  }

  if (!conversation.continues) {
    return { persistSession: true, sessionId: conversation.id };
  }

  return { persistSession: true, resume: conversation.continues, forkSession: true, sessionId: conversation.id };
}
