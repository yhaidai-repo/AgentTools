import type { RepoRef } from "@agenttools/runtime";
import type { GitIdentity } from "./GitIdentity";

// Whose name and email a run's commits carry: the user's, found for the run's repo, or null when there is none.
export interface WorkspaceIdentities {
  of(repo: RepoRef): Promise<GitIdentity | null>;
}
