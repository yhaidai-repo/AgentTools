import { vault, type PowerLoomDb } from "@powerloom/db";
import { asc, isNull } from "drizzle-orm";
import { hostTimeZone } from "./hostTimeZone";
import type { VaultReviewZone } from "./models/VaultReviewZone";
import { readWorkHours } from "./workHours";

/** The zone the Vault review agent's daily pick-up is read in when its Config names none, as PowerLoom's VaultReviewTime decides it: the zone the
 *  vaults work in (their Work hours zone, this PC's for one that chose none) when they agree, the first vault's (by name) when they differ,
 *  this PC's while there is no vault. */
export async function readVaultReviewZone(db: PowerLoomDb, host: string = hostTimeZone()): Promise<VaultReviewZone> {
  const vaults = await db.select({ name: vault.name }).from(vault).where(isNull(vault.removedAt)).orderBy(asc(vault.name));
  const zones = await Promise.all(vaults.map(async (row) => (await readWorkHours(db, row.name, host)).timeZone));

  return vaultReviewZoneOf(zones, host);
}

/** The zone an agent's cron is read in: its own, else for the vault review the vaults' (VaultReviewTime), else UTC (null). */
export function scheduleZoneOf(agent: { id: string; scheduleTimeZone?: string | null }, reviewZone: VaultReviewZone): string | null {
  return agent.scheduleTimeZone ?? (agent.id === VAULT_REVIEW_AGENT ? reviewZone.timeZone : null);
}

const VAULT_REVIEW_AGENT = "vault-review";

/** The zone of vaults in name order. */
export function vaultReviewZoneOf(zones: readonly string[], host: string): VaultReviewZone {
  return { timeZone: zones[0] ?? host, vaultsDiffer: new Set(zones).size > 1 };
}
