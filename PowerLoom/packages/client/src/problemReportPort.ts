import type { AttachmentFile, ProblemReportContent, ProblemReportPort } from "@powerloom/core";
import type { PowerLoomClient } from "./createPowerLoomClient";
import { filesForm } from "./filesForm";
import { powerloomFailure } from "./powerloomFailure";
import { LONG_REQUEST_TIMEOUT_MS } from "./serviceToken";

export function problemReportPort(powerloom: PowerLoomClient): ProblemReportPort {
  return {
    async draftProblemReport(report, files) {
      const { data, error, response } = await powerloom.POST("/api/problem-reports/drafts", { body: reportForm(report, files) as never, bodySerializer: (body) => body as unknown as FormData, signal: AbortSignal.timeout(LONG_REQUEST_TIMEOUT_MS) });

      return data ? { ok: true, value: data } : powerloomFailure(error, response);
    },
    async sendProblemReport(draftId) {
      const { data, error, response } = await powerloom.POST("/api/problem-reports/{id}/send", { params: { path: { id: draftId } }, signal: AbortSignal.timeout(LONG_REQUEST_TIMEOUT_MS) });

      return data ? { ok: true, value: data } : powerloomFailure(error, response);
    },
  };
}

// The drafts endpoint takes the report as JSON beside the files.
function reportForm(report: ProblemReportContent, files: AttachmentFile[]): FormData {
  const form = filesForm(files);

  form.append("report", JSON.stringify(report));

  return form;
}
