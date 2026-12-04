import type { TestCaseFile } from "@powerloom/core";

// A test cases note with the catalogue name of the repo it belongs to (the note's `repo` is the repo's folder key).
export interface RepoTestCaseFile {
  repoName: string;
  file: TestCaseFile;
}
