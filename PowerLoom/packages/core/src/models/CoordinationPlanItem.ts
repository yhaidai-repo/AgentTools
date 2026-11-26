import type { CoordinationPlanState } from "./CoordinationPlanState";

export interface CoordinationPlanItem {
  item: string;
  state: CoordinationPlanState;
}
