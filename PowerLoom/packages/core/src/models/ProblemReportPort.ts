import type { AttachmentFile } from "./AttachmentFile";
import type { Outcome } from "./Outcome";
import type { ProblemReportContent } from "./ProblemReportContent";
import type { ProblemReportDelivery } from "./ProblemReportDelivery";
import type { ProblemReportDraft } from "./ProblemReportDraft";

export interface ProblemReportPort {
  // Stores the report with its files; nothing is mailed.
  draftProblemReport(report: ProblemReportContent, files: AttachmentFile[]): Promise<Outcome<ProblemReportDraft>>;
  // Mails the draft to the report address, once; a mail that failed leaves it a draft.
  sendProblemReport(draftId: string): Promise<Outcome<ProblemReportDelivery>>;
}
