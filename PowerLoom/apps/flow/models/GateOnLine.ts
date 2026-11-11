// A review gate drawn on an execution diagram's connection: the step it holds back, the person's task to open, and the
// connection's middle, where the marker sits.
export interface GateOnLine {
  id: string;
  nodeId: string;
  reviewId: string;
  x: number;
  y: number;
}
