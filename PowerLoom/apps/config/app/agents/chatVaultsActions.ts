"use server";

import type { ActionResult } from "@powerloom/ui";
import { revalidatePath } from "next/cache";
import { chosenVaults } from "@/lib/chatVaultAccess";
import { getAgentConfig } from "@/lib/agentConfig";
import { vaultChoice } from "@/lib/currentVault";
import { saveChatVaultAccess } from "@/lib/saveChatVaultAccess";

// Configuration → Agents → Other vaults for chats (user decision 2026-12-04, moved here from the Chat agent's page): a switch
// saves as it flips. Only a person sets it, so it is no input of agent.update or of any MCP tool.
export async function saveChatVaultsAction(_previous: ActionResult | null, form: FormData): Promise<ActionResult> {
  const chosen = chosenVaults(form, (await vaultChoice()).vaults);

  if (!chosen.ok) {
    return { ok: false, message: chosen.error };
  }

  const saved = await saveChatVaultAccess(getAgentConfig(), chosen.value.vault, chosen.value.allowed);

  if (!saved.ok) {
    return { ok: false, message: saved.error };
  }

  revalidatePath("/", "layout");

  return { ok: true, message: "Saved. Open chats use it on their next call." };
}
