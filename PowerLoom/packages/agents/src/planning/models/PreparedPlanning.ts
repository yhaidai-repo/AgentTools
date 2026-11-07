import type { AgentWorkspace } from "@agenttools/runtime";
import type { WorkSubject } from "../../work/models/WorkSubject";

// What a planning run prepares once: the context of its work (its first message and .planning/PBI.md), the worktree it
// plans in and the content hash of the PBI or task the context was built from.
export interface PreparedPlanning {
  context: string;
  workspace: AgentWorkspace | null;
  contentHash: string;
  subject: WorkSubject;
}
