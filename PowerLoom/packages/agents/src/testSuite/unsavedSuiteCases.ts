import type { TestReport } from "../autotest/models/TestReport";
import type { SavedSuiteCases } from "./models/SavedSuiteCases";

// What a run with no repo saved: nothing. The report says why (withSuite).
export function unsavedSuiteCases(report: TestReport): SavedSuiteCases {
  return { ids: report.cases.map(() => null), saved: false, problem: null, changes: [] };
}
