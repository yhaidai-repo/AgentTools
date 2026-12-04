import type { SuiteEntry } from "./models/SuiteEntry";
import type { SuiteRunState } from "./models/SuiteRunState";

// A saved case as the report cites it: `<repo folder>/CASE-nnn`, null when the suite kept nothing for the entry.
export function suiteIdOfEntry(state: SuiteRunState, entry: SuiteEntry | undefined, id: string | undefined): string | null {
  if (!entry || !id) {
    return null;
  }

  return `${keyOfRepo(state, entry.repo)}/${id}`;
}

export function keyOfRepo(state: SuiteRunState, repo: string): string {
  return state.keys.find((entry) => entry.repo.toLowerCase() === repo.toLowerCase())?.key ?? repo;
}
