import { readExecutionAttentions, type ExecutionState } from "@powerloom/core/src/flows";
import type { ExecutionAttention } from "@powerloom/core/src/models/ExecutionAttention";
import type { FlowExecutionStatus } from "@powerloom/db";
import type { ExecutionBadge } from "@/models/ExecutionBadge";
import { getDb } from "./db";
import { executionStatusBadge } from "./executionStatus";

/** An execution as the badge reads it: only a running one has an attention. */
interface BadgeSubject {
  id: string;
  status: FlowExecutionStatus;
}

/** The one pill of an execution, on every page: from its status and, while it runs, its attention (executionStatusBadge). */
export function badgesOf(subjects: readonly BadgeSubject[], attentions: ReadonlyMap<string, ExecutionAttention>): Map<string, ExecutionBadge> {
  return new Map(subjects.map((subject) => [subject.id, executionStatusBadge({ status: subject.status, attention: attentions.get(subject.id) ?? NO_ATTENTION })]));
}

/** The pills of the executions whose state the page already read (the Tasks grid), so the badge rule stays here. */
export function badgesOfStates(subjects: readonly BadgeSubject[], states: ReadonlyMap<string, ExecutionState>): Map<string, ExecutionBadge> {
  return badgesOf(subjects, new Map([...states].map(([id, state]) => [id, state.attention])));
}

// A running execution whose tasks were not read says nothing is held: it reads as running.
const NO_ATTENTION: ExecutionAttention = { runInProgress: false, startable: false, waitingForItemId: null, heldReasons: [] };

/** The pills of the executions, reading the running ones' tasks in one query. */
export async function loadExecutionBadges(subjects: readonly BadgeSubject[]): Promise<Map<string, ExecutionBadge>> {
  const runningIds = subjects.filter((subject) => subject.status === "running").map((subject) => subject.id);

  return badgesOf(subjects, await readExecutionAttentions(getDb(), runningIds));
}
