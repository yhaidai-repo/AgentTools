import { z } from "zod";
import type { Command } from "../models/Command";
import type { CleanupReport } from "../models/CleanupReport";
import { cleanupPreviewMessage } from "./cleanupPreviewMessage";
import { vaultInput } from "./inputs";
import { mapOutcome } from "./mapOutcome";

// Settings → Sync → Cleanup's "Run now" and "Preview": with the saved settings; the run's report lands on the
// dashboard's Application tab, a preview's comes back here.
export const runCleanupCommand: Command<{ vault: string; preview?: boolean }, { message: string; report?: CleanupReport }> = {
  name: "cleanup.run",
  effect: "destructive",
  description: "Run the vault's cleanup now with its saved settings: closed PBIs, trash, failed imports, old run events, browser artefacts, SQL snapshot export folders and automatic local SQL backups past their buffers (in dry run it only reports; settings_get shows which). Confirm with the user first, saying whether it deletes or only reports. With preview true it deletes nothing whatever the settings say and answers the list of what a cleanup would take (store, target, size, age; at most 200 per store and a count of the rest): no confirmation needed.",
  input: z.object({ vault: vaultInput, preview: z.boolean().optional().describe("true: only list what a cleanup would take, deleting nothing") }),
  async run(context, input) {
    if (input.preview) {
      return mapOutcome(await context.powerloom.previewCleanup(input.vault), (report) => ({ message: cleanupPreviewMessage(report), report }));
    }

    return mapOutcome(await context.powerloom.runCleanup(input.vault), () => ({ message: "Cleanup started; its report shows on the dashboard's Application tab." }));
  },
};
