import type { PageLink } from "../models/PageLink";
import type { PageLinkBases } from "../models/PageLinkBases";
import { pageLinkOfRef } from "./pageLinkOfRef";
import { pageRefsOfJson } from "./pageRefsOfJson";
import { pageRefsOfText } from "./pageRefsOfText";

export const MAX_PAGE_LINKS = 30;

// The PowerLoom pages of the ids a tool result names: those its JSON keys carry and the RUN-n, FX-n and PBI-n written in
// the text, each once, in order of appearance. The vault is in each link so it opens in the vault the call worked in.
export function pageLinksOf(text: string, vault: string, bases: PageLinkBases): PageLink[] {
  const links = [...pageRefsOfJson(text), ...pageRefsOfText(text)].map((ref) => pageLinkOfRef(ref, vault, bases));

  return uniqueById(links.filter((link): link is PageLink => link !== null)).slice(0, MAX_PAGE_LINKS);
}

function uniqueById(links: PageLink[]): PageLink[] {
  return links.filter((link, index) => links.findIndex((other) => other.id === link.id) === index);
}
