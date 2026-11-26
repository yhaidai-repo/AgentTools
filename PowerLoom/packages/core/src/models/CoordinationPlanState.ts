// Where an item of a task's checklist stands (plan_update); the backend refuses any other state (CoordinationRules).
export const COORDINATION_PLAN_STATES = ["pending", "in-progress", "done", "blocked"] as const;

export type CoordinationPlanState = (typeof COORDINATION_PLAN_STATES)[number];
