// One check command of a repo (vault setting `repoCommands`): what a review runs in its sandbox to read the compiler's and
// analyzers' warnings. `{files}` in the command stands for the review's changed files: at most once, bare (never quoted), and
// the only {…} token allowed; a command without it runs on the whole repo. It is stored as typed. The engine passes each
// changed path as an argument of its own (an argv list, or each path shell-quoted), never pasted into a shell line: PR file
// names can hold spaces, `;`, `$(…)` and backticks.
export interface RepoCheck {
  name: string;
  command: string;
}
