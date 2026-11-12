/** The run's own git dir, as the sandbox mounts it. */
export interface OpenedRunRepo {
  runRepo: string;
  objectsDir: string;
  /** The branch's tip when the run started. */
  base: string;
}
