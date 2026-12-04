import type { TestSuiteChoice } from "@powerloom/ui";
import { vaultRootOf } from "./currentVault";
import { getDb } from "./db";
import { readTestCaseNotes } from "./testCaseNotes";
import { testSuiteChoicesOf } from "./testSuiteChoices";

// The vault's repos with their saved features; without a mounted vault the repos still show, with none.
export async function loadTestSuiteChoices(vault: string, repos: string[]): Promise<TestSuiteChoice[]> {
  const root = vaultRootOf(vault);

  return testSuiteChoicesOf(repos, root ? await readTestCaseNotes(getDb(), vault, root) : []);
}
