import type { PageLinkBases, PageRef } from "@powerloom/core";

/** The vault a session works in and where the apps are: what a result's page links are made from. */
export interface PageLinkContext {
  vault: string;
  bases: PageLinkBases;
  /** The vault each linked item belongs to, by the page's label; one that isn't there gets the call's vault. */
  vaultsOf: (refs: PageRef[]) => Promise<ReadonlyMap<string, string>>;
}
