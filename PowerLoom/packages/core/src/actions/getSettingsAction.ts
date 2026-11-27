import { z } from "zod";
import type { Action } from "../models/Action";
import type { VaultSettingsView } from "../models/VaultSettingsView";
import { readVault } from "../vaults";
import { readVaultSettingsView } from "../vaultSettingsView";
import { vaultInput } from "./inputs";

export const getSettingsAction: Action<{ vault: string }, VaultSettingsView> = {
  name: "settings.get",
  effect: "read",
  description: "Read a vault's Settings as the Settings page of the PowerLoom Configuration app (http://127.0.0.1:3130/settings by default) shows them: the Azure DevOps connection, the Confluence integration (switch, site, account, whether a token is saved; `usesFallback` while the vault saved nothing of its own and the old PowerLoom-wide account in .env applies), sync, imports, pull requests, the repo catalogue with each repo's build and test commands and review checks, the sandbox (image, package hosts, private package feeds), the Browser integration (switch, allowed origins), the sensitive data types hidden in screenshots (`sensitive`: `globalTypes`, the PowerLoom-wide ones that apply to every vault, secrets always among them, and the vault's `additionalTypes`), Read SQL connections, Read Azure, DevHub, cleanup, the facts setting (`facts.recheckDays`: days until a fact is re-checked), the work hours (`workHours`: time zone, working days, start and end of the day) and the global operational settings (`operations`: parallel runs, log retention, Local SQL memory, MCP idle minutes, `alwaysHiddenTypes`, the PowerLoom-wide sensitive data types; saved value, null = the .env default, and the value that applies). Never a secret: only whether a token is saved. Settings are changed on that page (the Azure DevOps and Confluence connections only there, because they hold tokens; repos also with repo_enable, repo_addLocal, repo_remove and repo_saveCommands; the sandbox also with sandbox_saveSettings, sandbox_savePackageFeed and sandbox_removePackageFeed; the browser with browser_saveSettings; the vault's sensitive data types with sensitive_saveSettings; the facts period with fact_saveSettings; the work hours with workHours_saveSettings; the operational settings, the PowerLoom-wide sensitive data types included, with operations_saveSettings).",
  input: z.object({ vault: vaultInput }),
  async run(context, input) {
    if (!(await readVault(context.db, input.vault))) {
      return { ok: false, error: `No vault ${input.vault} in PowerLoom.` };
    }

    return { ok: true, value: await readVaultSettingsView(context.db, input.vault) };
  },
};
