import type { ConfluenceSettings } from "./ConfluenceSettings";

// The PowerLoom-wide account from before Confluence became a per-vault integration: what a vault with no Confluence settings
// of its own falls back to, so an install that worked keeps working.
export interface LegacyConfluence {
  /** Switched on, as it always was; the token is the process's CONFLUENCE_API_TOKEN (empty where it isn't set). */
  settings: ConfluenceSettings;
  /** Whether a token is set where the API runs (the API reports it), for the app that can't see the process's own. */
  tokenSet: boolean;
}
