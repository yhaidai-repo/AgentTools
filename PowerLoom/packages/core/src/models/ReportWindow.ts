/** The time a problem report's other errors are read from: the reported runs' span, else the last day. */
export interface ReportWindow {
  from: Date;
  to: Date;
}
