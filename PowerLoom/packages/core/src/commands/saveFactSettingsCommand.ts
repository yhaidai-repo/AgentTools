import { z } from "zod";
import { DEFAULT_RECHECK_DAYS, MAX_RECHECK_DAYS } from "../factPeriod";
import type { Command } from "../models/Command";
import { vaultInput } from "./inputs";

// The vault's default re-check period for facts. The vault review skips a fact during its period, which saves its cost: a
// longer period costs less, a shorter one keeps facts fresher. A fact's proposal can still name its own period. PowerLoom
// saves it (the same call as its settings API) and refuses a vault it doesn't know.
export const saveFactSettingsCommand: Command<{ vault: string; recheckDays: number }, { recheckDays: number }> = {
  name: "fact.saveSettings",
  description: `Set the vault's default re-check period for facts, in days (${DEFAULT_RECHECK_DAYS} unless set): a confirmed or re-checked fact needs no re-check for that long, and the vault review leaves it alone meanwhile. A fact proposal can name its own period. Read the saved period with settings_get first (facts.recheckDays, null while none is saved), ask the user for the number if they didn't give it, show it and save after their yes.`,
  input: z.object({
    vault: vaultInput,
    recheckDays: z.number().int().min(1).max(MAX_RECHECK_DAYS).describe(`Days until a fact is re-checked, 1 to ${MAX_RECHECK_DAYS}`),
  }),
  async run(context, input) {
    return context.powerloom.saveFactSettings(input.vault, { recheckDays: input.recheckDays });
  },
};
