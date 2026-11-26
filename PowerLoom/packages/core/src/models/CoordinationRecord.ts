import type { CoordinationDecision } from "./CoordinationDecision";
import type { CoordinationPlan } from "./CoordinationPlan";

// What a task keeps for its runs besides their results, under its data's `coordination` (the backend's CoordinationData writes
// it): the checklist as last saved, and the decisions, oldest first.
export interface CoordinationRecord {
  plan: CoordinationPlan | null;
  decisions: CoordinationDecision[];
}
