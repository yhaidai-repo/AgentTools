import type { ApprovalMode, FlowMarkers, RunModel } from "@powerloom/core";

// Where a successful run's created tasks are written.
export interface TaskCommitContext {
  /** Null for a task without a PBI: what it creates is numbered across the app and lives in `vault`. */
  pbiId: number | null;
  /** The creating task's vault. */
  vault: string;
  /** The creating task: the parent of everything it created. */
  parentTaskId: string;
  /** The creating task's agent: the sender of its hand-offs. */
  agent: string;
  runId: number;
  depth: number;
  /** The docs vault, where a tech-writer task's note lives. */
  docsVault: string;
  /** The creating run's repos: a research task without a PBI reads them (the PBI's otherwise). */
  repos?: string[];
  /** The flow execution and node the creating task belongs to (PowerLoom Flow): what it creates inherits them. */
  flow?: FlowMarkers | null;
  /** The creating task's own node key (`data.key`): set on a node's own task only, so an orchestrated flow knows its entry's run from a task that only inherited the node. */
  flowKey?: string | null;
  /** The creating task's approval (default ask). On auto, a question with a suggested default is answered with it, a review that gates
   *  what follows is approved, and the tasks it creates run on auto. */
  approval?: ApprovalMode;
  /** The creating task's chosen model (`data.runModel`): the tasks it creates take it unless their creator chose another. */
  runModel?: RunModel | null;
}
