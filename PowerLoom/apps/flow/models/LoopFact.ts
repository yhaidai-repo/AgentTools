/** One loop of an execution in words (lib/loopFacts): "round 2 of 3", and why it ended once it did. */
export interface LoopFact {
  /** The loop's entry node: unique among the execution's loops. */
  key: string;
  /** Names the loop when the flow has several (the entry card's agent); null for the only one. */
  name: string | null;
  text: string;
  /** "loop limit reached" or "exited" once the loop ended; null while it runs. */
  ended: string | null;
  title: string;
}
