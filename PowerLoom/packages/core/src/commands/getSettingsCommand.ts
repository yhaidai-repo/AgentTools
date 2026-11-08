import { z } from "zod";
import type { Command } from "../models/Command";
import type { VaultSettingsView } from "../models/VaultSettingsView";
import { readVault } from "../vaults";
import { readVaultSettingsView } from "../vaultSettingsView";
import { vaultInput } from "./inputs";

export const getSettingsCommand: Command<{ vault: string }, VaultSettingsView> = {
  name: "settings.get",
  effect: "read",
  description: "Read a vault's Settings as the Settings page of the PowerLoom Configuration app (http://127.0.0.1:3130/settings by default) shows them: the Azure DevOps connection, sync, imports, pull requests, the repo catalogue with each repo's build and test commands, the sandbox (image, package hosts, private package feeds), the Browser integration (switch, allowed origins), the sensitive data types hidden in screenshots (`sensitive`: `globalTypes`, the PowerLoom-wide ones that apply to every vault, secrets always among them, and the vault's `additionalTypes`), Read SQL connections, Read Azure, DevHub, cleanup and the global operational settings (`operations`: parallel runs, log retention, the Confluence site and account, Local SQL memory, MCP idle minutes, `alwaysHiddenTypes`, the PowerLoom-wide sensitive data types; saved value, null = the .env default, and the value that applies). Never a secret: only whether a token is saved. Settings are changed on that page (repos also with repo_enable, repo_addLocal, repo_remove and repo_saveCommands; the sandbox also with sandbox_saveSettings, sandbox_savePackageFeed and sandbox_removePackageFeed; the browser with browser_saveSettings; the vault's sensitive data types with sensitive_saveSettings; the operational settings, the PowerLoom-wide sensitive data types included, with operations_saveSettings).",
  input: z.object({ vault: vaultInput }),
  async run(context, input) {
    if (!(await readVault(context.db, input.vault))) {
      return { ok: false, error: `No vault ${input.vault} in PowerLoom.` };
    }

    return { ok: true, value: await readVaultSettingsView(context.db, input.vault) };
  },
};
