import type { Action } from "../models/Action";
import type { ReportProblemInput } from "../models/ReportProblemInput";
import { textCleaner } from "../problemReports/cleanText";
import { collectDiagnostics } from "../problemReports/collectDiagnostics";
import { draftText } from "../problemReports/draftText";
import { readReportFiles } from "../problemReports/readReportFiles";
import { reportContent } from "../problemReports/reportContent";
import { reportProblemInput } from "../problemReports/reportProblemInput";
import { mapOutcome } from "./mapOutcome";

// A user's problem report to PowerLoom's author (user decision 2026-11-27: from chats only). This stores a draft;
// problem.send mails it.
export const reportProblemAction: Action<ReportProblemInput, { text: string }> = {
  name: "problem.report",
  description: "Prepare a problem report about PowerLoom for its author, to be mailed from the user's default mail account. This stores a draft and answers with the exact mail; nothing is sent. Use it when the user wants to report a PowerLoom bug, an agent's misbehaviour, a question or an idea (failure_report only records a failed tool call here). Ask the user for what you don't know, never invent it. PowerLoom adds diagnostics itself (recent errors, the runs and reported failures, its status) and hides secrets and PC folder paths there and in your text, not inside attached files. Show the user the whole mail, and send it with problem_send only after they agree.",
  input: reportProblemInput,
  async run(context, input) {
    const folders = context.hostFolders ?? [];
    const files = await readReportFiles(input.attachments, folders);

    if (!files.ok) {
      return files;
    }

    const clean = textCleaner(folders);
    const diagnostics = await collectDiagnostics(context, input, clean);
    const draft = await context.powerloom.draftProblemReport(reportContent(input, context.actor, diagnostics, clean), files.value);

    return mapOutcome(draft, (draft) => ({ text: draftText(draft, diagnostics) }));
  },
};
