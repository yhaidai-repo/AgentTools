// One result of `POST /api/vaults/{vault}/test-cases/save`: the case's new `Last result` line.
export interface TestCaseResultBody {
  id: string | null;
  identity: string | null;
  verdict: "pass" | "fail" | "blocked" | "not_run";
  /** yyyy-MM-dd */
  date: string;
  build: string;
  /** RUN-<n> */
  runId: string;
  bug: string | null;
}
