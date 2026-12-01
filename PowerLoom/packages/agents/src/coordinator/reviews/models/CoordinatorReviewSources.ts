import type { ActionContext } from "@powerloom/core";
import type { PowerLoomDb } from "@powerloom/db";
import type { FlowWorkers } from "../../../flowWorkers/FlowWorkers";
import type { CoordinationRecordTarget } from "../../models/CoordinationRecordTarget";
import type { ReviewScopeTask } from "./ReviewScopeTask";

/** What the Coordinator's review tools work with, built only for an agent whose Config grants them. */
export interface CoordinatorReviewSources {
  db: PowerLoomDb;
  /** The run's task: its PBI and vault give the reviews in scope. */
  task: ReviewScopeTask;
  /** The run's built-in action calls in the task's vault, with the runs' usage records (review_get reads costs). */
  actionContext: ActionContext;
  /** Where the run keeps its decision log. */
  records: CoordinationRecordTarget;
  /** The run's workers when its task is the entry of an orchestrated flow; null for any other run, which these tools refuse. */
  flowWorkers: FlowWorkers | null;
  /** The agent of the flow's node that takes the fix tasks (the Coordinator's worker), null when no node of the flow does. */
  fixAgentId: () => Promise<string | null>;
}
