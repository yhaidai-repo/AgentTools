/** One agent card of an execution's diagram on the Executions page, placed by its column and row. */
export interface DiagramCard {
  nodeId: string;
  agentId: string;
  x: number;
  y: number;
}
