import type { AgentExtensions, OpenedRunRepo } from "@agenttools/runtime";

// What a run's open worktree leaves for its end: its own git dir (a sandboxed run), the commands given to it, and the branch's tip when it started.
export interface OpenedWorkspace {
  run: OpenedRunRepo | null;
  extensions: AgentExtensions | null;
  startTip: string | null;
}
