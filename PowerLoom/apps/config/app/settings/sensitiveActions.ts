"use server";

import { saveOperationsSettingsCommand, saveSensitiveSettingsCommand } from "@powerloom/core";
import type { ActionResult } from "@powerloom/ui";
import { revalidatePath } from "next/cache";
import { requireVault } from "@/lib/currentVault";
import { runConfigCommand } from "@/lib/commandContext";

// Configuration → Agents → Sensitive data's one Save: the PowerLoom-wide types (the Operations setting alwaysHiddenTypes)
// and the types this vault adds on top (the command the MCP tool sensitive_saveSettings runs, so the types are checked in
// one place). The PowerLoom-wide ones are saved first; when they are refused, the vault's are left as they were.
export async function saveSensitiveTypesAction(_previous: ActionResult | null, form: FormData): Promise<ActionResult> {
  const global = await runConfigCommand(saveOperationsSettingsCommand, { alwaysHiddenTypes: form.getAll("alwaysHiddenTypes").map(String) });

  if (!global.ok) {
    return { ok: false, message: global.error };
  }

  const vault = await runConfigCommand(saveSensitiveSettingsCommand, { vault: await requireVault(), additionalTypes: form.getAll("additionalTypes").map(String) });

  revalidatePath("/", "layout");

  if (!vault.ok) {
    return { ok: false, message: vault.error };
  }

  return { ok: true, message: "Saved. The next screenshots and GIFs hide these types." };
}
