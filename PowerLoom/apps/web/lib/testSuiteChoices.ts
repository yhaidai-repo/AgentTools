import type { TestSuiteChoice } from "@powerloom/ui";
import type { RepoTestCaseFile } from "@/models/RepoTestCaseFile";

// Each enabled repo with the features its saved test cases already have, for the New task form's suite fields.
export function testSuiteChoicesOf(repos: string[], files: RepoTestCaseFile[]): TestSuiteChoice[] {
  return repos.map((repo) => ({ repo, features: files.filter((entry) => entry.repoName === repo).map((entry) => entry.file.feature).sort((a, b) => a.localeCompare(b)) }));
}
