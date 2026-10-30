import { z } from "zod";
import { originsInput, readBrowserSettings, saveBrowserSettings } from "../browserSettings";
import type { BrowserSettings } from "../models/BrowserSettings";
import type { Command } from "../models/Command";
import { vaultInput } from "./inputs";

// Settings → Data access → Browser: whether the vault's agents get the browser, and the origins it may reach. The list
// replaces the saved one whole, so a chat reads it first (settings_get) and shows the result.
export const saveBrowserSettingsCommand: Command<{ vault: string; enabled?: boolean; allowedOrigins: string[] }, BrowserSettings> = {
  name: "browser.saveSettings",
  description: "Set the vault's Browser integration (Settings → Data access → Browser): whether its agents get PowerLoom's browser tools, and the origins the browser and http_request may reach, as the full list that replaces the saved one. An origin is http(s)://host[:port] without a path; `*.example.com` allows its subdomains; localhost is the user's PC; PowerLoom itself is http://web:3000. Read the saved settings with settings_get first, ask the user for what they didn't give, show the resulting list and save after their yes.",
  input: z.object({
    vault: vaultInput,
    enabled: z.boolean().optional().describe("Agents get the browser tools; left out keeps the saved switch"),
    allowedOrigins: originsInput.describe("Every origin the browser may reach; replaces the saved list"),
  }),
  async run(context, input) {
    const saved = await readBrowserSettings(context.db, input.vault);
    const settings = { enabled: input.enabled ?? saved.enabled, allowedOrigins: input.allowedOrigins };

    await saveBrowserSettings(context.db, input.vault, settings);

    return { ok: true, value: settings };
  },
};
