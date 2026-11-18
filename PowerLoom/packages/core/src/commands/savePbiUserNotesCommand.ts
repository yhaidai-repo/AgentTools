import { z } from "zod";
import type { Command } from "../models/Command";
import { pbiIdInput } from "./inputs";
import { mapOutcome } from "./mapOutcome";

// The PBI page's Notes: the user's own section of the PBI note, read by the agents with the note. Not an MCP tool: only the page saves it.
export const savePbiUserNotesCommand: Command<{ adoId: number; text: string; loadedText: string }, { text: string }> = {
  name: "pbi.userNotes.save",
  description: "Replace the user's own notes on a PBI (the PBI note's Notes section; the next agent runs read it). loadedText is the text the page loaded: a stale one is refused.",
  input: z.object({
    adoId: pbiIdInput,
    text: z.string().describe("The whole new notes text"),
    loadedText: z.string().describe("The notes text the page loaded"),
  }),
  async run(context, input) {
    return mapOutcome(await context.powerloom.savePbiUserNotes(input.adoId, input.text, input.loadedText), (text) => ({ text }));
  },
};
