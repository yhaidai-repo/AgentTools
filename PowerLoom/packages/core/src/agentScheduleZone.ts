import { vault, type PowerLoomDb } from "@powerloom/db";
import { asc, isNull } from "drizzle-orm";
import { hostTimeZone } from "./hostTimeZone";
import { readWorkHours } from "./workHours";

/** The zone every agent's cron is read in, as PowerLoom's VaultZones.AgentZoneOf decides it (an agent has no zone of its own, and agents are shared
 *  by every vault): the first vault's (by name) Work hours zone, this PC's for a vault that chose none or while there is no vault. */
export async function readAgentScheduleZone(db: PowerLoomDb, host: string = hostTimeZone()): Promise<string> {
  const [first] = await db.select({ name: vault.name }).from(vault).where(isNull(vault.removedAt)).orderBy(asc(vault.name)).limit(1);

  return first === undefined ? host : (await readWorkHours(db, first.name, host)).timeZone;
}
