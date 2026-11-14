import { z } from "zod";
import type { Command } from "../models/Command";
import type { PbiFeedback } from "../models/PbiFeedback";
import { pbiIdInput } from "./inputs";
import { recordContextFields, recordContextInput } from "./recordContext";

export const finishPbiCommand: Command<PbiFeedback, { message: string; wwwRecordId: number | null }> = {
  name: "pbi.finish",
  effect: "destructive",
  description: "Finish a PBI in PowerLoom (status done; its open items but findings are cancelled; ADO is not changed) with the user's feedback: the agents' rating 1–10, the hours the user spent, and optionally what went wrong (logged as a WWW record). Ask the user for the rating, the hours they spent and what went wrong (and whose fault) before calling, as the Finish dialog does; never estimate them.",
  input: z.object({
    context: recordContextInput,
    adoId: pbiIdInput,
    rating: z.number().int().min(1).max(10).describe("The agents' rating of the PBI, 1 to 10"),
    effortHours: z.number().min(0).max(10_000).describe("The hours the user spent on the PBI"),
    whatWentWrong: z.string().trim().transform((text) => text || null).nullable().default(null).describe("What went wrong, if anything; it is logged as a WWW record"),
    fault: z.enum(["Human", "Agent"]).default("Agent").describe("Whose fault what went wrong was: Human or Agent (default Agent)"),
  }),
  async run(context, input) {
    const finished = await context.powerloom.finishPbi({ ...input, ...recordContextFields(context, input.context) }, context.actor);

    if (!finished.ok) {
      return finished;
    }

    return finished;
  },
};
