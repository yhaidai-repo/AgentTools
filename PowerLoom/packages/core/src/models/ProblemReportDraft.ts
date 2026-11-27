import type { ProblemReportDraftFile } from "./ProblemReportDraftFile";

/** A stored report that wasn't sent yet: the mail exactly as sending it would send it. */
export interface ProblemReportDraft {
  id: string;
  to: string;
  subject: string;
  text: string;
  files: ProblemReportDraftFile[];
  expiresAt: string;
}
