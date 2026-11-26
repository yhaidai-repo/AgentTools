import type { AgentCapabilities, AgentEvent, AgentWorkspace, RunLimits, ToolDefinition, ToolPolicy } from "@agenttools/runtime";

// Built during preparation (context, repos, first message).
export interface AgentRunInput {
  capabilities: AgentCapabilities;
  systemPrompt: string;
  firstMessage: string;
  /** What a continued run's note, which replaces the first message, also carries: the records its task keeps. */
  keptWithTask?: string;
  tools: ToolDefinition<any>[];
  limits: RunLimits;
  perRunBudgetUsd: number;
  /** Sees every agent event of the run, e.g. to keep what the SDK's own web tools returned (ReadLog). */
  observe?: (event: AgentEvent) => void;
  /** The worktree the runner prepares and runs the agent in; none = the host's folder, without built-in tools. */
  workspace?: AgentWorkspace;
  /** Checked before every tool call of the run, besides the runtime's own guards. */
  toolPolicy?: ToolPolicy;
  /** A run counts as success only if this says its required output exists (e.g. write_refinement was called). */
  hasRequiredOutput: () => boolean;
}
