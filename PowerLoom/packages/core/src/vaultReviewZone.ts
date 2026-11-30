import { vault, type PowerLoomDb } from "@powerloom/db";
import { asc, isNull } from "drizzle-orm";
import type { VaultReviewZone } from "./models/VaultReviewZone";
import { readValue, vaultSettingKey } from "./settings";
import { WORK_HOURS_KEY } from "./workHours";

/** The zone the Vault review agent's daily pick-up is read in when its Config names none, as PowerLoom's VaultReviewTime decides it: the zone the
 *  vaults saved in their Work hours when they agree, the first vault's (by name) when they differ, none (UTC) when none saved one. */
export async function readVaultReviewZone(db: PowerLoomDb): Promise<VaultReviewZone> {
  const vaults = await db.select({ name: vault.name }).from(vault).where(isNull(vault.removedAt)).orderBy(asc(vault.name));
  const saved = await Promise.all(vaults.map(async (row) => (await readValue<{ timeZone?: string }>(db, vaultSettingKey(row.name, WORK_HOURS_KEY)))?.timeZone ?? null));

  return vaultReviewZoneOf(saved);
}

/** The zone an agent's cron is read in: its own, else for the vault review the vaults' (VaultReviewTime), else UTC (null). */
export function scheduleZoneOf(agent: { id: string; scheduleTimeZone?: string | null }, reviewZone: VaultReviewZone): string | null {
  return agent.scheduleTimeZone ?? (agent.id === VAULT_REVIEW_AGENT ? reviewZone.timeZone : null);
}

const VAULT_REVIEW_AGENT = "vault-review";

/** The zone of vaults in name order, each with the zone it saved or null. */
export function vaultReviewZoneOf(zones: readonly (string | null)[]): VaultReviewZone {
  const named = zones.filter((zone): zone is string => zone !== null && zone.trim() !== "");

  return { timeZone: named[0] ?? null, vaultsDiffer: new Set(named).size > 1 };
}
