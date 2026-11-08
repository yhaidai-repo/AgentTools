import { z } from "zod";
import type { Command } from "../models/Command";
import type { SensitiveSettings } from "../models/SensitiveSettings";
import type { SensitiveType } from "../models/SensitiveType";
import { saveSensitiveSettings } from "../sensitiveData";
import { additionalSensitiveTypes, sensitiveTypesInput } from "../sensitiveTypes";
import { vaultInput } from "./inputs";

// Settings → Data access → Sensitive data: the types the vault hides in screenshots and GIFs on top of the PowerLoom-wide ones (set with operations_saveSettings).
// The list replaces the saved one whole, so a chat reads it first (settings_get) and shows the result.
export const saveSensitiveSettingsCommand: Command<{ vault: string; additionalTypes: SensitiveType[] }, SensitiveSettings> = {
  name: "sensitive.saveSettings",
  description: "Set the sensitive data types the vault hides in screenshots and GIFs (Settings → Data access → Sensitive data), as the full list that replaces the saved one. The PowerLoom-wide types (server-names, hostnames, real-names, secrets, addresses; all hidden unless operations_saveSettings unticks some, and secrets always) apply to every vault and are not set here; a vault adds to them, today with phi. Read the saved settings with settings_get first, show the resulting list and save after the user's yes.",
  input: z.object({
    vault: vaultInput,
    additionalTypes: sensitiveTypesInput.describe("Every type the vault adds to the PowerLoom-wide ones: phi; replaces the saved list. One of the five PowerLoom-wide types is accepted and not stored"),
  }),
  async run(context, input) {
    const settings = { additionalTypes: additionalSensitiveTypes(input.additionalTypes) };

    await saveSensitiveSettings(context.db, input.vault, settings);

    return { ok: true, value: settings };
  },
};
