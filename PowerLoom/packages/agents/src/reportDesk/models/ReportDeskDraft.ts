import type { ReportProposal } from "./ReportProposal";

export interface ReportDeskDraft {
  proposal: ReportProposal | null;
  reply: string | null;
}
