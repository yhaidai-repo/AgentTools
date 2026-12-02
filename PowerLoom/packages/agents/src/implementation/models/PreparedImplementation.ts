import type { AgentWorkspace } from "@agenttools/runtime";
import type { BuildCommands, PhasePlan, PlanMode } from "@powerloom/db";
import type { WorkHold } from "../../work/models/WorkHold";
import type { WorkSubject } from "../../work/models/WorkSubject";
import type { HandOver } from "./HandOver";
import type { ReviewOutcome } from "./ReviewOutcome";

// What an implementation run prepares once: what the review decided, and for an approved plan the worktree it builds in
// with the repo's build and test commands.
export interface PreparedImplementation {
  subject: WorkSubject;
  outcome: ReviewOutcome;
  handOver: HandOver;
  workspace: AgentWorkspace | null;
  commands: BuildCommands;
  /** Why the work branch can't open yet (a hot-fix without a base, a pull request on another branch); null when it can. */
  hold?: WorkHold | null;
  /** Why GSD's sub-agents got no code rules; the build records it as a deviation. */
  rulesProblem?: string | null;
  /** The GSD mode the approved plan stored (KI-039); missing or null for a plan saved before modes, which is large. */
  mode?: PlanMode | null;
  /** The approved plan's plans: a trivial or medium build is read against them. */
  plans?: PhasePlan[];
}
