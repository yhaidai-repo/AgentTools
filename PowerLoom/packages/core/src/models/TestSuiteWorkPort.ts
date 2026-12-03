import type { AddTestCaseInput } from "./AddTestCaseInput";
import type { ChangedTestCase } from "./ChangedTestCase";
import type { Outcome } from "./Outcome";
import type { RetireTestCaseInput } from "./RetireTestCaseInput";
import type { UpdateTestCaseInput } from "./UpdateTestCaseInput";

// The changes to a vault's test cases notes, made by PowerLoom's API (the one writer: note locks, line endings kept, ids never reused). A refusal
// (a case that is missing or already retired, a feature without notes) is an error outcome with the reason. Autotest's run commit saves through
// the API's `test-cases/save` itself (agents' `postTestCases`), not through this port.
export interface TestSuiteWorkPort {
  addTestCase(vault: string, testCase: AddTestCaseInput): Promise<Outcome<ChangedTestCase>>;
  updateTestCase(vault: string, change: UpdateTestCaseInput): Promise<Outcome<ChangedTestCase>>;
  retireTestCase(vault: string, retirement: RetireTestCaseInput): Promise<Outcome<ChangedTestCase>>;
}
