import type { FileResult } from "./FileResult";

/** The host's own place for the file tools of a run (PowerLoom: the run's sandbox container, where a file is read and changed as the sandbox's user, so no
 *  file call of the run reaches the runner's own file system). Paths are absolute, as the host mounts the worktree. A host that cannot do the work throws
 *  or answers with the reason; the tool never falls back to the runner's files. */
export interface FileHost {
  /** The lines of a file, numbered, from `offset` (1-based) for at most `limit` lines. */
  read(path: string, window: { offset?: number; limit?: number }): Promise<FileResult>;

  /** Replaces `oldString` in the file: the one place it occurs, or every place with `replaceAll`. */
  edit(path: string, edit: { oldString: string; newString: string; replaceAll: boolean }): Promise<FileResult>;

  /** Writes the whole file, and the folders above it. */
  write(path: string, content: string): Promise<FileResult>;
}
