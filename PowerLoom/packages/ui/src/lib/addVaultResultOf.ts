import type { AddedVault, Outcome } from "@powerloom/core";
import type { AddVaultResult } from "../models/AddVaultResult";

// Adding a vault also tells which one, so the menu can select it and the dialog can offer to configure it.
export function addVaultResultOf(added: Outcome<AddedVault>): AddVaultResult {
  if (!added.ok) {
    return { ok: false, message: added.error, vault: null };
  }

  return { ok: true, vault: added.value.vault, message: `${added.value.vault} added, its folder and files prepared (${added.value.created.length} created). Its features are off.` };
}
