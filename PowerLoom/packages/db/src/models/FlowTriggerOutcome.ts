// What became of a recorded sync event (`flow_trigger_event.outcome`): "pending" until its flows ran, "started" when at
// least one execution started, "no-flow" when no flow listens, "failed" when none could start, "seeded" for an ADO Task that
// was there before the vault's task detection began.
export const FLOW_TRIGGER_OUTCOMES = ["pending", "started", "no-flow", "failed", "seeded"] as const;

export type FlowTriggerOutcome = typeof FLOW_TRIGGER_OUTCOMES[number];
