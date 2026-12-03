import type { ActionContext } from "../models/ActionContext";
import type { Outcome } from "../models/Outcome";
import type { TestCaseFile } from "../models/TestCaseFile";
import { diskReaders } from "../testSuite/diskReaders";
import { readTestCaseFiles } from "../testSuite/readTestCases";
import { testCaseKeysOf } from "../testSuite/testCaseKeys";
import { mountedVaultRoot } from "../vaultPage/vaultRoot";

/** The vault's folder on disk and the test cases notes of the repos asked for. */
export interface TestSuiteFiles {
  root: string;
  files: TestCaseFile[];
}

// The vault's test cases notes for these catalogue repos, read from the mounted vault folder: each repo name is resolved to its test-case folder key
// with one query on `repo`, so a repo whose folder key differs from its name finds its notes.
export async function testCaseFilesOf(context: ActionContext, vault: string, repos: string[], features?: string[]): Promise<Outcome<TestSuiteFiles>> {
  const root = await mountedVaultRoot(vault, context.db);

  if (!root.ok) {
    return root;
  }

  const keys = await testCaseKeysOf(context.db, vault, repos);
  const { read, list } = diskReaders(root.value);
  const files = await readTestCaseFiles(read, list, keys.map((key) => key.key), features);

  return { ok: true, value: { root: root.value, files } };
}
