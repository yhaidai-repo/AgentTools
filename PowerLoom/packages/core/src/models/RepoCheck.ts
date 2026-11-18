// One check command of a repo (vault setting `repoCommands`): what a review runs in its sandbox to read the compiler's and
// analyzers' warnings. `{files}` in the command stands for the review's changed files.
export interface RepoCheck {
  name: string;
  command: string;
}
