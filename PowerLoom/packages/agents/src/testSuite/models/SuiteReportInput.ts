// The parts of write_test_report's input the suite checks look at.
export interface SuiteReportInput {
  status: "complete" | "partial" | "not_found" | "blocked";
  cases: {
    ref: string;
    title: string;
    criterion: string;
    steps: string[];
    data: string;
    expected: string;
    feature?: string;
    source?: string;
    repo?: string;
    change_reason?: string;
  }[];
  results: { case: string; verdict: string }[];
}
