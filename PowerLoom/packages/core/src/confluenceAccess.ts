import type { ConfluenceAccess } from "./models/ConfluenceAccess";
import type { ConfluenceStatus } from "./models/ConfluenceStatus";
import type { OperationsSettings } from "./models/OperationsSettings";
import { trustedSite } from "./operationsSettings";

// The API reports its .env defaults at start (the site, the account, whether CONFLUENCE_API_TOKEN is set; the token stays
// there); the site and account Settings saved win over them, so a change counts without a restart.
export function confluenceAccessOf(status: ConfluenceStatus | null, saved: OperationsSettings): ConfluenceAccess {
  const email = saved.confluenceEmail ?? status?.email ?? null;
  const site = saved.confluenceSite ?? trustedSite(status?.site);
  const tokenSet = status?.tokenSet === true;

  return { email, site, tokenSet, ready: tokenSet && Boolean(email) && isHttps(site) };
}

function isHttps(site: string | null): boolean {
  return site !== null && URL.canParse(site) && new URL(site).protocol === "https:";
}
