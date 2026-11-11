/** A loop the edges form (flowLoopsOf): `nodes` run from the entry round the circle; `decider` is the node whose optional call `closingEdge` leads back into the entry. */
export interface FlowLoop {
  nodes: string[];
  entry: string;
  closingEdge: string;
  decider: string;
  max: number;
}
