import type { SnapshotOwner } from "@powerloom/core";
import type { PlanContent } from "@powerloom/db";
import type { RunOutput } from "../outputs/models/RunOutput";
import { INSPECT_SCHEMA_VERSION } from "./readPlan";

// The task type the plan hands on to: the implementation agent takes it.
export const IMPLEMENT_TASK_TYPE = "implement";

// The outputs of a successful run's plan, for PowerLoom to write in one step: the plan as the owner's (the PBI's or the task's)
// next version, with the inspect snapshot it was read from and the content hash of what it was made from (implementation
// compares it with the same now); and the implementation agent's tasks marked as readers of the review's answers (user decision
// 2026-10-29: its tasks are marked, so the gate lets a review that asked for changes through to it, HandoffGates.cs, and it
// hands the changes back to planning).
export function planOutputs(plan: { owner: SnapshotOwner; content: PlanContent; inspect: unknown; contentHash: string | null } | null, reviewReaderTaskIds: string[]): RunOutput[] {
  const written: RunOutput[] = plan ? [{ kind: "plan", payload: { owner: plan.owner, content: plan.content, inspect: plan.inspect, schemaVersion: INSPECT_SCHEMA_VERSION, contentHash: plan.contentHash } }] : [];

  return reviewReaderTaskIds.length > 0 ? [...written, { kind: "review-readers", payload: { taskIds: reviewReaderTaskIds } }] : written;
}
