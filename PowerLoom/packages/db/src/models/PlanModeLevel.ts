// How much of GSD a PBI's planning and implementation use (KI-039): trivial plans and builds without GSD, medium uses GSD's
// quick planner and one executor, large is the full project path. A plan saved before modes existed is large.
export const PLAN_MODE_LEVELS = ["trivial", "medium", "large"] as const;

export type PlanModeLevel = typeof PLAN_MODE_LEVELS[number];
