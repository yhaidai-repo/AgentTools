import type { PlanCheck, PlanMode } from "@powerloom/db";

// What only the agent knows of its plan: no file holds the plan checker's last verdict, and the style defaults it took
// are its own. The mode is the one plan_mode chose, with the quick task folder write_plan names for a trivial or medium plan.
export interface ReportedPlan {
  summary: string;
  checker: PlanCheck;
  assumptions: string[];
  mode?: PlanMode;
}
