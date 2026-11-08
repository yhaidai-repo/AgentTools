// Where a run view links to: each app routes to its own pages, so the shared components take the addresses as a prop.
export interface RunHrefs {
  /** A run's page; its Download is this address plus /export. */
  run: (runId: number) => string;
  /** A task's page: under its PBI, or on the Tasks page for a task without one. */
  task: (task: { id: string; pbiId: number | null }) => string;
  /** A PBI's page. */
  pbi: (adoId: number) => string;
}
