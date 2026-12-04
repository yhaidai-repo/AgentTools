import type { TestCase } from "@powerloom/core";
import type { SuiteRunState } from "./models/SuiteRunState";

const CASE_REF = /^(?:([A-Za-z0-9][A-Za-z0-9._ -]*)\/)?CASE-(\d+)$/i;

/** A report case's `ref` that names a saved case: `CASE-<n>`, or `<repo folder>/CASE-<n>`. */
export interface CaseRef {
  qualifier: string | null;
  number: number;
}

export function parseCaseRef(ref: string): CaseRef | null {
  const match = CASE_REF.exec(ref.trim());

  return match ? { qualifier: match[1] ?? null, number: Number(match[2]) } : null;
}

export function isCaseRef(ref: string): boolean {
  return parseCaseRef(ref) !== null;
}

/** A saved case as the report and the batch cite it: `<repo folder>/CASE-nnn`. */
export function suiteIdOf(testCase: TestCase): string {
  return `${testCase.repo}/${testCase.id}`;
}

// The saved case a ref names, among the cases the run read. A bare ref names a case of the case's `repo`, or of the only repo the run reads.
export function findSuiteCase(state: SuiteRunState, repo: string | null, ref: string): TestCase | null {
  const parsed = parseCaseRef(ref);
  const key = parsed ? keyFor(state, parsed.qualifier ?? repo) : null;

  if (!parsed || key === null) {
    return null;
  }

  return state.files.filter((file) => file.repo.toLowerCase() === key.toLowerCase()).flatMap((file) => file.cases).find((testCase) => testCase.number === parsed.number) ?? null;
}

// A repo's folder key from its catalogue name or from the key itself; without a name, the key of the only repo the run reads.
function keyFor(state: SuiteRunState, name: string | null): string | null {
  if (name === null) {
    return state.keys.length === 1 ? state.keys[0].key : null;
  }

  const lowered = name.toLowerCase();
  const known = state.keys.find((entry) => entry.repo.toLowerCase() === lowered || entry.key.toLowerCase() === lowered);

  return known ? known.key : name;
}
