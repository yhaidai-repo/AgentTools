// What became of a recorded sync event (`flow_trigger_event.outcome`): "pending" until its flows ran, "waiting" while a flow waits
// for the active execution on its PBI, "running" while one message runs them, "started" when at least one execution started,
// "partial" when some started and another threw, "no-flow" when no flow listens, "failed" when none could start, "seeded" for a PBI
// that was there before the vault's detection began, "skipped" when every flow was left out on purpose (a draft that
// already has its docs task).
export const FLOW_TRIGGER_OUTCOMES = ["pending", "waiting", "running", "started", "partial", "no-flow", "failed", "seeded", "skipped"] as const;

export type FlowTriggerOutcome = typeof FLOW_TRIGGER_OUTCOMES[number];
