// How an edge of an orchestrated flow lets the entry node call its worker (FlowEdge's `mode`), as the backend's FlowWorkerModes spells it:
// in a live agent session (the default when left out) or through a task the worker runs while the entry node coordinates.
export const FLOW_WORKER_MODES = ["live", "task"] as const;

export type FlowWorkerMode = typeof FLOW_WORKER_MODES[number];
