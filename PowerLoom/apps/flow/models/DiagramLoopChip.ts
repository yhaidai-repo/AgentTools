/** A loop's chip on an execution's diagram: on the arc of the call that closes the loop, showing the loop's maximum passes. */
export interface DiagramLoopChip {
  edgeId: string;
  max: number;
  x: number;
  y: number;
}
