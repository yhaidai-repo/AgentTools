import { z } from "zod";
import type { Action } from "../models/Action";
import type { WwwRecordUpdate } from "../models/WwwRecordUpdate";
import { oneLineInput, vaultInput } from "./inputs";
import { mapOutcome } from "./mapOutcome";
import { recordContextFields, recordContextInput } from "./recordContext";

export const updateWwwRecordAction: Action<WwwRecordUpdate, { id: string }> = {
  name: "www.update",
  description: "Change a What-went-wrong record in a vault's www-log.md: its status, resolution, preventive action or where that action was applied. Sets Updated to today and recalculates the statistics; give only what changes, from what the user said, and show the change before calling.",
  input: z.object({
    context: recordContextInput,
    vault: vaultInput,
    id: z.string().regex(/^WWW-\d+$/, "a record id like WWW-007").describe("The record's id, e.g. WWW-007"),
    status: z.enum(["open", "resolved"]).optional(),
    resolution: oneLineInput.optional().describe("How it was resolved; replaces the line"),
    preventiveAction: oneLineInput.optional().describe("What prevents it next time; replaces the line"),
    appliedAt: oneLineInput.optional().describe("Where the preventive action was applied (a rule, note, skill or commit); replaces the line"),
  }),
  async run(context, input) {
    const updated = await context.powerloom.updateWwwRecord({ ...input, ...recordContextFields(context, input.context) });

    return mapOutcome(updated, (id) => ({ id }));
  },
};
