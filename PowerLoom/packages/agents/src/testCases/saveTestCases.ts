import { commitRunOutputs } from "../outputs/commitRunOutputs";
import type { TestCaseRecord } from "../models/TestCaseRecord";

// The PBI's test cases become exactly what Azure DevOps links now: PowerLoom writes the new and changed ones and drops the unlinked ones.
export async function saveTestCases(powerloomUrl: string, pbiId: number, cases: TestCaseRecord[], fetcher?: typeof fetch): Promise<void> {
  const rows = cases.map(({ adoId, title, state, priority, rev, stepsMd, parameters }) => ({ adoId, title, state, priority: priority ?? null, rev, stepsMd, parameters: parameters ?? null }));

  await commitRunOutputs(powerloomUrl, 0, null, [{ kind: "test-cases", payload: { pbiId, cases: rows } }], fetcher);
}
