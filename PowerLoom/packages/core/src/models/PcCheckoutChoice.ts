// A checkout on the PC a task may name: what the select shows (a local repository's name, or `<repo> · <branch>` for one of its worktrees)
// and the folder's full path under the repos folder.
export interface PcCheckoutChoice {
  label: string;
  path: string;
}
