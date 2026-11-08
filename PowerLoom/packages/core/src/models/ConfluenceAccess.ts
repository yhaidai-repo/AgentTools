// Whether Confluence pages can be fetched, and with which account and site: what Settings saved over what .env gave.
export interface ConfluenceAccess {
  email: string | null;
  site: string | null;
  tokenSet: boolean;
  /** Token, account and a trusted https site are all there. */
  ready: boolean;
}
