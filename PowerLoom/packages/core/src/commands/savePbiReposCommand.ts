import { z } from "zod";
import type { Command } from "../models/Command";
import { pbiIdInput } from "./inputs";

export const savePbiReposCommand: Command<{ adoId: number; repos: string[] }, { saved: number }> = {
  name: "pbi.saveRepos",
  description: "Set the repos a PBI is worked on in (research and design clone these); answers refinement's open repo question. Offer the vault's catalog (list_repos) and set what the user chose, as the PBI page's repo picker does.",
  input: z.object({ adoId: pbiIdInput, repos: z.array(z.string().trim().min(1)).describe("The repos the PBI is worked on in, as list_repos names them") }),
  async run(context, input) {
    const saved = await context.powerloom.savePbiRepos(input.adoId, input.repos);

    if (!saved.ok) {
      return saved;
    }

    return { ok: true, value: { saved: saved.value } };
  },
};
