import { z } from "zod";
import type { Action } from "../models/Action";
import { adoIntegrationProblem } from "../settings";
import { vaultInput } from "./inputs";
import { mapOutcome } from "./mapOutcome";

// Import now: PowerLoom reads the vault's connected mailboxes (the mail sync) now instead of on the import schedule.
export const importNowAction: Action<{ vault: string }, { message: string }> = {
  name: "pbi.importNow",
  description: "Import now: PowerLoom reads the vault's connected mailboxes now: ADO work item links in new mail sync those PBIs (the link job reads only the mails of its chosen mailbox whose subject it lists, and needs the vault's Azure DevOps integration: without it the job is skipped, and the answer says so) and New mail flows whose filter matches start in every vault. Confirm with the user first, naming the vault.",
  input: z.object({ vault: vaultInput }),
  async run(context, input) {
    const withoutLinkJob = await adoIntegrationProblem(context.db, input.vault);

    return mapOutcome(await context.powerloom.syncAdo(input.vault, null, "imports"), () => ({ message: importQueuedMessage(withoutLinkJob) }));
  },
};

// Mail is read in every vault; the meeting-mail link job needs Azure DevOps and is skipped without it, which the answer says.
function importQueuedMessage(linkJobProblem: string | null): string {
  const queued = "Import queued: the connected mailboxes are read and New mail flows start for matching mail.";

  return linkJobProblem === null ? `${queued} The Backlog updates in a few seconds.` : `${queued} The meeting-mail link job is skipped: ${linkJobProblem}`;
}
