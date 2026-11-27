import type { Evidence } from "./Evidence";

// How an action checks the evidence a run's agent cites against what the run has read.
export interface ReadLogHook {
  /** What is wrong with the cited sources, written for the agent; empty when every one holds. */
  evidenceProblems(evidence: Evidence[]): string[];
}
