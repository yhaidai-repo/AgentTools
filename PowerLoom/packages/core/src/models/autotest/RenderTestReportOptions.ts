import type { CaseResult } from "./CaseResult";

// What a page can change in the rendered report: the Recording cell of a result, which defaults to the file names.
export interface RenderTestReportOptions {
  recordingCell?: (result: CaseResult) => string;
}
