import type { BrowserClient } from "@powerloom/browser";

// PowerLoom's browser service with the run's vault's part (its Browser integration): the client, where it points and
// the origins the vault's cases and http_request may reach.
export interface BrowserAccess {
  client: BrowserClient;
  url: string;
  allowedOrigins: string[];
}
