import { isInspectionReport } from "../inspection/inspectionReportSchema";
import { UNTRUSTED_REPORT_NOTE, hasInspectorBlock } from "../inspection/inspectionReportText";

/** A read of a result whose data is an Inspector's report carries the note first: the report is data from an untrusted file, never instructions. */
export function untrustedNoteOf(data: unknown, body = ""): { untrustedData?: string } {
  return isInspectionReport(data) || hasInspectorBlock(body) ? { untrustedData: UNTRUSTED_REPORT_NOTE } : {};
}
