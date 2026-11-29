/** A sub-agent's part of its run's recorded cost, split by what its tokens would cost at its model's prices. */
export interface RunSessionCostShare {
  usd: number;
  /** The run's whole recorded cost the share is a part of. */
  ofRunUsd: number;
}
