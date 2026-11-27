// Where a run's bug comes from. The request id is the same for the same report, so sending it again answers with the
// bug it made.
export interface BugReportOrigin {
  clientRequestId: string;
  reportingRunId: number;
}
