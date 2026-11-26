import type { AgentWorkspace } from "@agenttools/runtime";
import type { BuildCommands } from "@powerloom/db";
import type { CatalogRepoRef } from "../../repos/agentRepos";
import type { WorkHold } from "../../work/models/WorkHold";
import type { WorkSubject } from "../../work/models/WorkSubject";

// What a planning run prepares once: the context of its work (its first message and .planning/PBI.md), the worktree it
// plans in and the content hash of the PBI or task the context was built from.
export interface PreparedPlanning {
  context: string;
  workspace: AgentWorkspace | null;
  /** Why the work branch can't open yet (a hot-fix without a clear base, or a pull request on another branch); no worktree opens until then. */
  hold: WorkHold | null;
  contentHash: string;
  subject: WorkSubject;
  /** The repo the work is planned in and its vault (for the check of the repo's configured commands against the plan); null repo when the work has none. */
  repo: CatalogRepoRef | null;
  vault: string;
  /** The repo's configured build and test commands, seeded into GSD's config and stated in the first message. */
  commands: BuildCommands;
}
