// What the API reported at startup about its Confluence access (the token stays in the API): the .env defaults for the
// account and the site, and whether CONFLUENCE_API_TOKEN is set. Settings saved over the first two count from then on
// (see confluenceAccessOf). A record from before `tokenSet` existed counts as no token until the API restarts.
export interface ConfluenceStatus {
  email: string | null;
  site?: string | null;
  tokenSet?: boolean;
}
