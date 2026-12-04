import type { TestCaseDraftBody } from "./TestCaseDraftBody";
import type { TestCaseResultBody } from "./TestCaseResultBody";

// What the API takes to save a run's cases and results into one repo's suite (at most 50 of each).
export interface SaveTestCasesBody {
  repo: string;
  cases: TestCaseDraftBody[];
  results: TestCaseResultBody[];
}
