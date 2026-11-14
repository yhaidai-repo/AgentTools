import type { RepoRef } from "@agenttools/runtime";

/** A run whose branch is taken from its git dir into the shared clone: the branch and the tip it started at, and the places a sandbox mounts to make its bundle. */
export interface RunToHandOver {
  repo: RepoRef;
  runId: string;
  branch: string;
  base: string;
  worktree: string;
  /** The run's own git dir and the shared object store (read-only), as the sandbox mounts them. */
  runRepo: string;
  objectsDir: string;
}
