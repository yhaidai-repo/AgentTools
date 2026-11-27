import { config, type PowerLoomDb } from "@powerloom/db";
import { inArray } from "drizzle-orm";
import type { VaultActionListing } from "../models/VaultActionListing";
import type { VaultUserActions } from "../models/VaultUserActions";
import { saveValue } from "../settings";
import { readVaults } from "../vaults";
import { userActionList } from "./userActionList";

// One config row per vault: what a host's latest load of the vault's actions gave.
const LISTING_KEY = "userActions";

export async function saveVaultActionListing(db: PowerLoomDb, vault: string, loaded: VaultUserActions): Promise<void> {
  const { actions, errors } = userActionList(loaded);
  const listing: VaultActionListing = { vault, loadedAt: new Date().toISOString(), actions, errors };

  await saveValue(db, listingKey(vault), listing);
}

/** The latest listing of each vault PowerLoom works for that a host has loaded, by vault name. */
export async function readVaultActionListings(db: PowerLoomDb): Promise<VaultActionListing[]> {
  const keys = (await readVaults(db)).map((vault) => listingKey(vault.name));
  const rows = keys.length === 0 ? [] : await db.select({ value: config.value }).from(config).where(inArray(config.key, keys));

  return rows.map((row) => row.value as VaultActionListing).sort((left, right) => left.vault.localeCompare(right.vault));
}

function listingKey(vault: string): string {
  return `${LISTING_KEY}:${vault}`;
}
