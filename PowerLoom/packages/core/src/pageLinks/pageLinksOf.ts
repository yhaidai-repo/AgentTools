import type { PageLink } from "../models/PageLink";
import type { PageLinkBases } from "../models/PageLinkBases";
import type { PageRef } from "../models/PageRef";
import { pageLinkOfRef } from "./pageLinkOfRef";

// The PowerLoom pages of the refs. The vault is in each link so it opens in the vault the item belongs to.
export function pageLinksOf(refs: PageRef[], vaultOf: (ref: PageRef) => string, bases: PageLinkBases): PageLink[] {
  return refs.map((ref) => pageLinkOfRef(ref, vaultOf(ref), bases)).filter((link): link is PageLink => link !== null);
}
