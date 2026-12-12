import type { PageLinkBases } from "@powerloom/core";

/** The vault a session works in and where the apps are: what a result's page links are made from. */
export interface PageLinkContext {
  vault: string;
  bases: PageLinkBases;
}
