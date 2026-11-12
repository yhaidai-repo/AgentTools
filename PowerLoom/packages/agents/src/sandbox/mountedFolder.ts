/** The shell's folder as the sandbox has it when the worktree is mounted at the runner's own paths: the same folder when it is inside the worktree, else the worktree's root. */
export function folderInMount(worktree: string, cwd: string): string {
  const root = forwardSlashes(worktree).replace(/\/+$/, "");
  const folder = forwardSlashes(cwd).replace(/\/+$/, "");

  return folder === root || folder.startsWith(`${root}/`) ? folder : root;
}

function forwardSlashes(path: string): string {
  return path.replace(/\\/g, "/");
}
