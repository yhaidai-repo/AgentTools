import type { CoordinationPlanItem } from "./CoordinationPlanItem";

// A task's checklist as one run saved it; a later save replaces it.
export interface CoordinationPlan {
  items: CoordinationPlanItem[];
  runId: number;
  updatedAt: string;
}
