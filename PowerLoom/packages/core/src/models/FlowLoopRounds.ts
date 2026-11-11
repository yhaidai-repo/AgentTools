// One loop of an execution (the backend's FlowLoopView): the round its tasks have reached (0 before the first node has a task), the
// maximum and why the loop ended. `stopReason` is null while the loop runs or was stopped by something else: "exited" when its last
// task closed before the maximum round, "limit-reached" when it closed in the last round (the deciding agent could only hand on or stop).
export interface FlowLoopRounds {
  entry: string;
  nodes: string[];
  closingEdge: string;
  round: number;
  max: number;
  stopReason: "exited" | "limit-reached" | null;
}
