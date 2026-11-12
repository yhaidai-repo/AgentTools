/** What importing a run's branch into the shared clone did: `tip` is the branch's new tip, null when the run made no commit. */
export interface RunImportOutcome {
  tip: string | null;
  commits: number;
}
