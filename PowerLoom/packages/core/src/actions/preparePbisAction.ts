import { z } from "zod";
import type { Action } from "../models/Action";
import { pbiIdInput } from "./inputs";
import { mapOutcome } from "./mapOutcome";
import { skippedPbis } from "./skippedPbis";

// The Backlog's and the PBI page's Prepare: notes written, a refinement task each.
export const preparePbisAction: Action<{ adoIds: number[] }, { queued: number[]; skipped: string[]; message: string }> = {
  name: "pbi.prepare",
  description: "Prepare one or several PBIs: PowerLoom writes their notes and queues a refinement task each (it starts on the refinement schedule or agent_run). Closed PBIs are skipped (reopen first). Ask the user which PBIs when they didn't name them; never pick them yourself.",
  input: z.object({ adoIds: z.array(pbiIdInput).min(1).describe("The PBIs to prepare") }),
  async run(context, input) {
    const prepared = await context.powerloom.preparePbis(input.adoIds);

    return mapOutcome(prepared, (value) => ({ queued: value.queued, skipped: skippedPbis(value), message: `${value.queued.length} PBI(s) queued: notes written and a refinement task each.` }));
  },
};
