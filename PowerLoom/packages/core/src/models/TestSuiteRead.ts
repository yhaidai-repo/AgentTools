import type { TestCase } from "./TestCase";
import type { TestSuiteFeature } from "./TestSuiteFeature";

// What `testSuite.read` answers: the features of the repos asked for and their cases that match.
export interface TestSuiteRead {
  /** The notes the cases came from, in the order read. */
  paths: string[];
  /** For a run agent's own call only: the cases as the notes have them, each with its version. */
  text?: string;
  features: TestSuiteFeature[];
  cases: Omit<TestCase, "text">[];
}
