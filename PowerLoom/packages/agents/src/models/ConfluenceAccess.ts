import type { ConfluenceClient } from "@powerloom/confluence";

// The run's vault's Confluence account for agents with the integration on (user decision 2026-11-09: per vault). While the
// vault's integration is off or incomplete there is no client, and `problem` says so in the words the tools answer with.
export interface ConfluenceAccess {
  client: ConfluenceClient | null;
  /** The vault's trusted site; search needs it. */
  site: string | null;
  problem: string | null;
}
