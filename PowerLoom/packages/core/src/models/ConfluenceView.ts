// A vault's Confluence integration as Configuration and settings.get show it: never the token, only whether one applies.
export interface ConfluenceView {
  enabled: boolean;
  site: string;
  email: string;
  hasToken: boolean;
  /** The vault saved no Confluence settings yet, so the old PowerLoom-wide account (.env) applies until it does. */
  usesFallback: boolean;
}
