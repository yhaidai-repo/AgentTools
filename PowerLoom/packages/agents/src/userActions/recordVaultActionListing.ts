import { saveVaultActionListing, type VaultUserActions } from "@powerloom/core";
import type { PowerLoomDb } from "@powerloom/db";

/** Saves what a vault's load gave, for the Config page; a failed save never stops the session or the run that loaded it. */
export async function recordVaultActionListing(db: PowerLoomDb, vault: string, loaded: VaultUserActions): Promise<void> {
  try {
    await saveVaultActionListing(db, vault, loaded);
  } catch (error) {
    console.error(`user actions of vault ${vault} not recorded: ${error instanceof Error ? error.message : String(error)}`);
  }
}
