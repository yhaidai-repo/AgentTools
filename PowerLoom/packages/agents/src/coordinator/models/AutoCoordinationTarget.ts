/** Where the Coordinator's calls go: PowerLoom, for this one run (PowerLoom checks it is an Auto orchestrated flow's entry). */
export interface AutoCoordinationTarget {
  powerloomUrl: string;
  runId: number;
  fetcher?: typeof fetch;
}
