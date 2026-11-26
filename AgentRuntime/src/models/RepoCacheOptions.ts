import type { GitRetryPolicy } from "./GitRetryPolicy";

export interface RepoCacheOptions {
  /** Folder holding one checkout per repo. */
  root: string;
  /** Extra HTTP header for git (e.g. "Authorization: Basic …"); passed per command, never stored. */
  authHeader?: string;
  /** Git settings for signed-in commands instead of `authHeader` (e.g. a header per host), read on every command so a
   *  changed token counts at once; passed per command, never stored. */
  gitAuth?: () => string[];
  /** Minimum minutes between fetches of one repo, unless a caller of acquire() passes its own. */
  refreshMinutes: number;
  /** Kill a git command after this long; default 15. */
  gitTimeoutMinutes?: number;
  /** How a signed-in git command (the ones that reach the remote, a partial clone's checkout included) is tried again on a transient network failure. */
  gitRetry?: GitRetryPolicy;
}
