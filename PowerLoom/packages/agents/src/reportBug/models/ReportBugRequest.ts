// The body of POST /api/bugs (the backend's ReportBugRequest).
export interface ReportBugRequest {
  parent: string;
  title: string;
  descriptionMd: string | null;
  priority: number | null;
  actor: string;
  clientRequestId: string;
  reportingTaskId: string;
  reportingRunId: number;
}
