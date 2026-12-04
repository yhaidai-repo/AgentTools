import type { TestSuiteInput } from "@powerloom/core";

// What a test run uses of the suite: from the task's test-suite block, or, without one, a build run of the repos the run opened.
export interface SuiteScope {
  mode: "build" | "regression";
  /** The task's block, when it has a valid one. */
  block: TestSuiteInput | null;
  /** The catalogue repos whose suite the run reads and saves to: the block's repo, else the repos the run opened. Empty: nothing is saved. */
  repos: string[];
  /** The block's features; empty for a build run that names none, and for a regression of every feature. */
  features: string[];
  /** Feature notes the block names as criteria. */
  notes: string[];
  /** What is under test when the block names it. */
  build: string;
}
