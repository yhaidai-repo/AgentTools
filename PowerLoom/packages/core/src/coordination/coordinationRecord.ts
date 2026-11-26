import { z } from "zod";
import { COORDINATION_PLAN_STATES } from "../models/CoordinationPlanState";
import type { CoordinationRecord } from "../models/CoordinationRecord";

const planSchema = z.object({
  items: z.array(z.object({ item: z.string(), state: z.enum(COORDINATION_PLAN_STATES) })),
  runId: z.number(),
  updatedAt: z.string(),
});

const decisionSchema = z.object({ what: z.string(), why: z.string(), assumption: z.boolean(), runId: z.number(), at: z.string() });

const recordSchema = z.object({ plan: planSchema.nullable(), decisions: z.array(decisionSchema) });

/** The coordination record stored under `coordination`; null when there is none, or it holds neither an item nor a decision. */
export function coordinationRecordOf(stored: unknown): CoordinationRecord | null {
  const parsed = recordSchema.safeParse(stored);

  return parsed.success ? filledRecordOf(parsed.data) : null;
}

/** The coordination record a task's data keeps; null when it keeps none. */
export function taskCoordinationRecordOf(data: unknown): CoordinationRecord | null {
  return coordinationRecordOf((data as { coordination?: unknown } | null)?.coordination);
}

/** What one run left in its task's record: the decisions it recorded, and the checklist when it saved the latest one. */
export function runCoordinationRecordOf(data: unknown, runId: number): CoordinationRecord | null {
  const record = taskCoordinationRecordOf(data);

  if (!record) {
    return null;
  }

  const plan = record.plan?.runId === runId ? record.plan : null;

  return filledRecordOf({ plan, decisions: record.decisions.filter((decision) => decision.runId === runId) });
}

// A cleared checklist is no checklist.
function filledRecordOf({ plan, decisions }: CoordinationRecord): CoordinationRecord | null {
  const filledPlan = plan && plan.items.length > 0 ? plan : null;

  return filledPlan || decisions.length > 0 ? { plan: filledPlan, decisions } : null;
}
