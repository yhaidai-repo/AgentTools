import { bodyWithDetails, inspectionReportProblems, inspectionResultText, inspectionUnformattedText, readInspectionReport } from "@powerloom/core";
import type { ResultFormat } from "../result/models/ResultFormat";

const NEEDS_REPORT = "data: the inspection report form is required with status complete (kind, file, type, contents, verdict, counts, evidence, summary)";

// The Inspector's write_result (coordinator plan, Inspector): the report is data in a fixed form, refused when it doesn't fit; a result that gives up
// (partial, blocked) may have no report and says why in its body.
export const INSPECTION_FORMAT: ResultFormat = {
  problems(status, data) {
    if (data === undefined) {
      return status === "complete" ? [NEEDS_REPORT] : [];
    }

    return inspectionReportProblems(data);
  },
  shape(data) {
    return data === undefined ? null : inspectionResultText(readInspectionReport(data));
  },
  contain(draft) {
    // The evidence entries (a ref, a note, a quote) are the model's text and stay out of the stored result: the report form holds the evidence.
    if (draft.data !== null && inspectionReportProblems(draft.data).length === 0) {
      return { ...draft, evidence: [] };
    }

    const text = inspectionUnformattedText(draft.status, draft.body);

    return { ...draft, body: bodyWithDetails(text.body, text.details), data: null, evidence: [] };
  },
};
