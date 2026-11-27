// Where a Report desk run's outputs go: the report, its task and the run that commits them.
export interface ReportDeskCommit {
  powerloomUrl: string;
  runId: number;
  rootRunId: number;
  reportId: string;
  taskId: string;
}
