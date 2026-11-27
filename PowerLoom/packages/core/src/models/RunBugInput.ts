import type { Evidence } from "./Evidence";

// What bug.report takes from a run's agent: the bug in its words, and what the run read that proves it.
export interface RunBugInput {
  title: string;
  descriptionMd: string;
  evidence: Evidence[];
  priority?: number;
  /** The PBI the bug was found on (id or link); left out, the PBI of the run's task. */
  parent?: string;
}
