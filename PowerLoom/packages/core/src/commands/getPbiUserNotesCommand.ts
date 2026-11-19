import { z } from "zod";
import type { Command } from "../models/Command";
import { pbiIdInput } from "./inputs";
import { mapOutcome } from "./mapOutcome";

export const getPbiUserNotesCommand: Command<{ adoId: number }, { text: string }> = {
  name: "pbi.userNotes.get",
  effect: "read",
  description: "The user's own notes on a PBI (the PBI note's Notes section, which the agents read). Read only: the notes are the user's, so no tool writes them; they edit them on the PBI's My notes tab.",
  input: z.object({ adoId: pbiIdInput }),
  async run(context, input) {
    return mapOutcome(await context.powerloom.pbiUserNotes(input.adoId), (text) => ({ text }));
  },
};
