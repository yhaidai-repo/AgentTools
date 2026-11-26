// Where a run's coordination records go: PowerLoom's API, under the run, whose task keeps them.
export interface CoordinationRecordTarget {
  powerloomUrl: string;
  runId: number;
  fetcher?: typeof fetch;
}
