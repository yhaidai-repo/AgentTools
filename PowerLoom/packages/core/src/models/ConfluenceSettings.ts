// A vault's Confluence integration (user decision 2026-11-09: per vault, like Azure DevOps, with its own switch and
// token). Linked pages are fetched, and the agents' Confluence tools work, only while it is on and complete.
export interface ConfluenceSettings {
  enabled: boolean;
  /** The trusted site, an https address without a user name or password. */
  site: string;
  /** The Atlassian account the pages are fetched as. */
  email: string;
  /** An Atlassian API token (id.atlassian.com → Security → API tokens); stored in the database, never shown again. */
  apiToken: string;
}
