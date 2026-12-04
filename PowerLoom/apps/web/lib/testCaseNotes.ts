import { enabledRepos, readTestCaseFiles, sameKey, testCaseKeysOf } from "@powerloom/core";
import { diskReaders } from "@powerloom/core/src/testSuite/diskReaders";
import type { PowerLoomDb } from "@powerloom/db";
import type { RepoTestCaseFile } from "@/models/RepoTestCaseFile";

// The test cases notes of the vault's enabled repos, read from the vault mount: each repo's catalogue name is resolved to its
// test-case folder key (one query), and each note is named by its repo's catalogue name again. A repo without notes adds nothing.
export async function readTestCaseNotes(db: PowerLoomDb, vault: string, root: string): Promise<RepoTestCaseFile[]> {
  const names = (await enabledRepos(db, vault)).map((row) => row.name);
  const keys = await testCaseKeysOf(db, vault, names);
  const { read, list } = diskReaders(root);
  const files = await readTestCaseFiles(read, list, keys.map((entry) => entry.key));

  return files.flatMap((file) => {
    const repoName = keys.find((entry) => sameKey(entry.key, file.repo))?.repo;

    return repoName === undefined ? [] : [{ repoName, file }];
  });
}
