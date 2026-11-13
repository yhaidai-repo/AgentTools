import type { AgentCapabilities } from "./AgentCapabilities";
import type { AgentExtensions } from "./AgentExtensions";
import type { AgentWorkspace } from "./AgentWorkspace";
import type { Conversation } from "./Conversation";
import type { FileHost } from "./FileHost";
import type { ModelRef } from "./ModelRef";
import type { ProjectSettingSource } from "./ProjectSettingSource";
import type { RunLimits } from "./RunLimits";
import type { ShellHost } from "./ShellHost";
import type { ShellRoute } from "./ShellRoute";
import type { ToolDefinition } from "./ToolDefinition";
import type { ToolPolicy } from "./ToolPolicy";

export interface AgentRequest {
  runId: string;
  model: ModelRef;
  systemPrompt: string;
  firstMessage: string;
  // `any`: tools with different input shapes share one list.
  tools: ToolDefinition<any>[];
  limits: RunLimits;
  capabilities?: AgentCapabilities;
  /** Keeps the run's conversation (and continues an earlier one) when the runtime keeps conversations; else ignored. */
  conversation?: Conversation;
  /** Aborts the run from outside, e.g. when a budget is exceeded. */
  signal?: AbortSignal;
  /**
   * The folder the agent works in; the host process's working folder by default. Kept conversations are looked up in
   * the runtime's own folder, so a run with its own folder should not keep one.
   */
  cwd?: string;
  /** Settings the agent loads from its working folder; none by default. Adapters without folder settings ignore it. */
  settingSources?: ProjectSettingSource[];
  /** Commands, sub-agents and settings the runner gives the run in place of the folder's own (see AgentExtensions); adapters without them ignore it. */
  extensions?: AgentExtensions;
  /** Variables added to the environment of the agent's own processes (its tools' commands), e.g. a commit identity. */
  env?: Record<string, string>;
  /** Checked before every tool call, together with the runtime's own guards for the run's grants. */
  toolPolicy?: ToolPolicy;
  /** Shell commands the host runs elsewhere instead of the run's shell (see ShellRoute); adapters without a shell ignore it. */
  shellRoute?: ShellRoute;
  /** Where every shell command of a run with the shell grant runs (see ShellHost). Without it such a run has no shell, unless the runtime is set to the runner's own shell (AGENT_SHELL_LOCAL=1, for development and tests). */
  shellHost?: ShellHost;
  /** Where the file tools of a run with its own folder read and change files (see FileHost). Without it a runtime that offers file tools of its own (Codex) has none. */
  fileHost?: FileHost;
  /** The worktree the host prepares for the run; see AgentWorkspace. */
  workspace?: AgentWorkspace;
}
