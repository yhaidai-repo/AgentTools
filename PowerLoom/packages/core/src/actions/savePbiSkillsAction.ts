import { z } from "zod";
import type { Action } from "../models/Action";
import type { PbiSkillChoices } from "../models/PbiSkillChoices";
import { pbiIdInput } from "./inputs";

export const savePbiSkillsAction: Action<PbiSkillChoices, { saved: number }> = {
  name: "pbi.saveSkills",
  description: "Set the skills every later agent on a PBI loads (at most 5); from then on refinement leaves the list. Offer the known skills (skill_list) and set what the user chose, as the PBI page's skill picker does.",
  input: z.object({ adoId: pbiIdInput, skills: z.array(z.object({ name: z.string().trim().min(1), reason: z.string().trim().default("") })).describe("The skills every later agent on the PBI loads (at most 5): each its name (skill_list) and why it fits") }),
  async run(context, input) {
    const saved = await context.powerloom.savePbiSkills(input);

    if (!saved.ok) {
      return saved;
    }

    return { ok: true, value: { saved: saved.value } };
  },
};
