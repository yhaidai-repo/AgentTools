import { z } from "zod";
import type { Command } from "../models/Command";
import { SYNC_HANDLERS, type SyncHandlers } from "../models/SyncHandlers";
import { saveSyncHandlers } from "../syncHandlers";
import { readVault } from "../vaults";
import { vaultInput } from "./inputs";

type SaveSyncHandlersInput = { vault: string; ado?: SyncHandlers["ado"]; pr?: SyncHandlers["pr"] };

const handlerInput = z.enum(SYNC_HANDLERS);

// Settings → Sync → "Syncs handled by": the Configuration app's choice, per vault, of the app that handles each sync.
export const saveSyncHandlersCommand: Command<SaveSyncHandlersInput, SyncHandlers> = {
  name: "sync.saveHandlers",
  description: "Choose, for a vault, which app handles its ADO sync (`ado`) and its pull request sync (`pr`): `management` (the default: the sync queues agent tasks as before) or `flow` (the sync queues no agent task and instead raises its events for the flows whose `trigger` names them, and every flow on the trigger runs, one paid execution each). With `ado` on flow: new bugs (ado.newBug, one event per parent PBI), new PBIs from the sync or the mail import (ado.newPbi, which replaces the import's automatic Prepare) and new ADO Tasks (ado.newTask); non-bug PBIs the sync brings are only raised, never prepared. With `pr` on flow: pr.assigned and pr.newComment. An event no flow listens to is only recorded. A sync left out keeps its handler. Choose flow only when the Flow app is installed. Ask the user which app should handle each sync and show them the result.",
  input: z.object({ vault: vaultInput, ado: handlerInput.optional().describe("Who handles the ADO sync: management or flow"), pr: handlerInput.optional().describe("Who handles the pull request sync: management or flow") }),
  async run(context, input) {
    if (!(await readVault(context.db, input.vault))) {
      return { ok: false, error: `No vault ${input.vault} in PowerLoom.` };
    }

    return { ok: true, value: await saveSyncHandlers(context.db, input.vault, { ado: input.ado, pr: input.pr }) };
  },
};
