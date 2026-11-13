import { z } from "zod";
import type { Command } from "../models/Command";
import { vaultInput } from "./inputs";
import { mapOutcome } from "./mapOutcome";

// The Backlog's Import now: PowerLoom reads the vault's connected mailboxes (the mail sync) now instead of on the import schedule.
export const importNowCommand: Command<{ vault: string }, { message: string }> = {
  name: "pbi.importNow",
  description: "Import now: PowerLoom reads the vault's connected mailboxes now: ADO work item links in new mail sync those PBIs (the link job needs the vault's Azure DevOps integration; New mail flows don't) and New mail flows whose filter matches start. Confirm with the user first, naming the vault.",
  input: z.object({ vault: vaultInput }),
  async run(context, input) {
    return mapOutcome(await context.powerloom.syncAdo(input.vault, null, "imports"), () => ({ message: "Import queued; the Backlog updates in a few seconds." }));
  },
};
