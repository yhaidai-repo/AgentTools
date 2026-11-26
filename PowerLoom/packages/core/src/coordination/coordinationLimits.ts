// What may be kept with a task, as the agent's tools say it; the backend enforces the same (CoordinationRules). The whole record
// is read into the first message of every later run of the task, so its sizes and counts are capped.
export const COORDINATION_LIMITS = {
  decisions: 40,
  what: 300,
  why: 600,
  planItems: 30,
  planItem: 200,
} as const;
