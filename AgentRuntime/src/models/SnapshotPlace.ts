/** Where a snapshot of uncommitted edits is made: git runs in `cwd` with these settings and variables (a PC checkout's work tree, its excludes and line endings), on top of
 *  `base`; `workTree` is the folder whose files are read. */
export interface SnapshotPlace {
  cwd: string;
  workTree: string;
  base: string;
  config: string[];
  env: Record<string, string>;
}
