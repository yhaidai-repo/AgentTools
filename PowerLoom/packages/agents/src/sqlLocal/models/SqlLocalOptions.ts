import type { LocalSqlSettings } from "@powerloom/core";

// What the tools use from the outside, replaceable in a test.
export interface SqlLocalOptions {
  /** Calls PowerLoom's API (registering and unregistering the connection). */
  fetcher: typeof fetch;
  /** The vault's Local SQL settings as they are now: the switch and every connection, one a tool call registered included. */
  readLocalSql: () => Promise<LocalSqlSettings>;
  /** The memory limit of a new server in MB as Settings → Data access → Local SQL has it now, read at each provision. */
  readMemoryMb: () => Promise<number>;
  /** The clock the claims and the activity window are measured with. */
  now: () => Date;
  /** Other agents' writes within this many minutes stop a restore (replacing), reset or remove. */
  activityWindowMinutes: number;
}
