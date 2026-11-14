import type { AgentWorkspace } from "@agenttools/runtime";

// Where a fix task works: the review it belongs to, its pull request and the worktree of the PR's source branch.
export interface FixPlace {
  prId: number;
  prTitle: string;
  commentIds: string[];
  workspace: AgentWorkspace;
}
