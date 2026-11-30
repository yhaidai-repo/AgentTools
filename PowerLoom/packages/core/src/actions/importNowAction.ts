import { z } from "zod";
import type { Action } from "../models/Action";
import { adoIntegrationProblem } from "../settings";
import { vaultInput } from "./inputs";
import { mapOutcome } from "./mapOutcome";

// Import now: PowerLoom reads the vault's connected mailboxes (the mail sync) now instead of on the import schedule.
export const importNowAction: Action<{ vault: string }, { message: string }> = {
  name: "pbi.importNow",
  description: "Import now: PowerLoom reads the vault's connected mailboxes now: ADO work item links in new mail sync those PBIs (the link job reads only the mails of its chosen mailbox whose subject it lists, and needs the vault's Azure DevOps integration; New mail flows don't) and New mail flows whose filter matches start. Confirm with the user first, naming the vault.",
  input: z.object({ vault: vaultInput }),
  async run(context, input) {
    const problem = await adoIntegrationProblem(context.db, input.vault);

    if (problem) {
      return { ok: false, error: problem };
    }

    return mapOutcome(await context.powerloom.syncAdo(input.vault, null, "imports"), () => ({ message: "Import queued; the Backlog updates in a few seconds." }));
  },
};
