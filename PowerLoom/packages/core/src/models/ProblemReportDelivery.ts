/** How the mail server took a report: `detail` says why when it didn't. */
export interface ProblemReportDelivery {
  ok: boolean;
  detail: string;
}
