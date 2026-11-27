import { z } from "zod";
import type { Action } from "../models/Action";

// Destructive: a sent mail can't be taken back.
export const sendProblemReportAction: Action<{ draftId: string }, { text: string }> = {
  name: "problem.send",
  effect: "destructive",
  needsPersonYes: true,
  description: "Send a problem report draft made by problem_report to PowerLoom's author, exactly as it was shown. Show the user that mail first; PowerLoom asks the user for their yes before it sends, because a sent mail can't be taken back. A draft can be sent once, within 1 hour; at most 5 reports go out a day.",
  input: z.object({
    draftId: z.uuid().describe("The draft's id, as problem_report answered it"),
  }),
  async run(context, input) {
    const sent = await context.powerloom.sendProblemReport(input.draftId);

    if (!sent.ok) {
      return sent;
    }

    return sent.value.ok
      ? { ok: true, value: { text: `The report was sent. ${sent.value.detail}` } }
      : { ok: false, error: `The report wasn't sent: ${sent.value.detail}\nThe draft is kept, so problem_send can try again within its hour.` };
  },
};
