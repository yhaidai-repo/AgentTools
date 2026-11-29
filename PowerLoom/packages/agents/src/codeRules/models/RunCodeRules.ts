// The code rules a run's GSD sub-agents are given: in full those that apply to the plan's files, a line for each other one
// (all of them in full when a plan names no file), and why they could not be read.
export interface RunCodeRules {
  matched: string;
  unmatched: string[];
  /** Every rule in full, for looking one up; empty when `matched` already holds them all. */
  all: string;
  problem: string | null;
}
