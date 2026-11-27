import type { ProblemDiagnostics } from "../models/ProblemDiagnostics";
import type { ProblemReportDraft } from "../models/ProblemReportDraft";
import type { ProblemReportDraftFile } from "../models/ProblemReportDraftFile";

/** The draft as a chat shows it: everything that would leave the PC, then how to send it. */
export function draftText(draft: ProblemReportDraft, diagnostics: ProblemDiagnostics): string {
  return [
    `Draft ${draft.id}: not sent yet. Show the user this whole mail and ask before sending it.`,
    `To: ${draft.to}\nSubject: ${draft.subject}\nAttachments: ${draft.files.map(attachmentLine).join(", ")}`,
    draft.text.trimEnd(),
    // The mail's text only counts the diagnostics: the user has to see what report.json takes along.
    `Attached report.json also carries these diagnostics, exactly as sent:\n${JSON.stringify(diagnostics, null, 2)}`,
    `To send exactly this mail, call problem_send with draftId ${draft.id}. It is valid for 1 hour, until ${draft.expiresAt}.`,
  ].join("\n\n");
}

function attachmentLine({ name, size }: ProblemReportDraftFile): string {
  return `${name} (${Math.max(1, Math.ceil(size / 1024))} KB)`;
}
