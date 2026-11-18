import type { CodexOptions, ThreadOptions } from "@openai/codex-sdk";
import type { AgentRequest } from "../../models/AgentRequest";
import { cliBaseEnv } from "../../shell/cliBaseEnv";
import type { ToolDefinition } from "../../models/ToolDefinition";
import { codexInstructions } from "./codexToolNames";
import type { CodexToolServer } from "./CodexToolServer";

// `tools` are the ones the run's MCP server offers (codexTools), not only the request's.
export function codexOptions(request: AgentRequest, codexHome: string, server: CodexToolServer, tools: ToolDefinition<any>[]): CodexOptions {
  // Only what the Codex CLI needs of the runner's environment (cliBaseEnv); its sign-in is in CODEX_HOME, never in a variable.
  return {
    env: { ...cliBaseEnv(process.env), ...homeOf(request), CODEX_HOME: codexHome },
    config: {
      developer_instructions: codexInstructions(request.systemPrompt, tools, { gsd: request.workspace?.gsd === true, worktree: request.cwd }),
      project_doc_max_bytes: 0,
      // No folder is a project root, so the CLI reads skills of the thread folder only, never of a parent that holds a `.git`.
      project_root_markers: [],
      features: { shell_tool: false, multi_agent: request.capabilities?.subAgents === true, hooks: false, memories: false, remote_plugin: false, apps: false, plugins: false, goals: false, view_image: false, computer_use: false, browser_use: false, image_generation: false, in_app_browser: false, workspace_dependencies: false, skill_search: false, sleep_tool: false },
      // The run's own tools, chosen by the host for this run: Codex would ask before any tool not marked read-only, and
      // with approval policy never that ask is a refusal ("MCP tool call requires approval"). Nobody answers in a run.
      // A tool call may wait for another agent's answer (start_agent with wait): Codex cuts a call at the server's tool_timeout_sec,
      // so it is the whole run's time (no call outlives the run) plus a margin, never the CLI's own default.
      mcp_servers: { agent: { url: server.url, http_headers: { Authorization: "Bearer " + server.token }, required: true, default_tools_approval_mode: "approve", tool_timeout_sec: toolTimeoutSeconds(request) } },
    },
  };
}

const TOOL_TIMEOUT_MARGIN_SECONDS = 30;

export function toolTimeoutSeconds(request: AgentRequest): number {
  return Math.ceil(request.limits.timeoutMs / 1000) + TOOL_TIMEOUT_MARGIN_SECONDS;
}

// The thread works in an empty folder of the runner's own, never in the run's worktree: the CLI reads AGENTS.md, config, hooks and skills from its working
// folder and above, and a worktree is a folder the agent writes. The worktree is reached only through the run's tools, in its sandbox.
export function codexThreadOptions(request: AgentRequest, directory: string): ThreadOptions {
  return {
    model: request.model.model,
    modelReasoningEffort: request.model.effort,
    sandboxMode: "read-only",
    approvalPolicy: "never",
    networkAccessEnabled: false,
    workingDirectory: directory,
    skipGitRepoCheck: true,
    webSearchMode: request.capabilities?.webAccess ? "live" : "disabled",
  };
}

// A GSD run is started with a home of the runner's own that holds its skills (`.agents/skills`); any other run keeps the runner's home, as before.
function homeOf(request: AgentRequest): Record<string, string> {
  const home = request.extensions?.cliHome;

  return home ? { HOME: home, USERPROFILE: home } : {};
}
