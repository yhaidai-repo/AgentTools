// Who creates the task after a run: the run's agent (`agent`), or something else, the flow engine (`flow`).
export const NEXT_STEPS = ["agent", "flow"] as const;

export type NextStep = typeof NEXT_STEPS[number];
