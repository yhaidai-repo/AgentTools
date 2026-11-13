/** The folder name of a branch's worktree below its repo's folder: the branch name with every run of characters other than letters, digits, `_`, `.` and `-` made one `-`. */
export function worktreeFolderName(branch: string): string {
  return branch.replace(/[^\w.-]+/g, "-");
}
