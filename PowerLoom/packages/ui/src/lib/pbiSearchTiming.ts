import { parsePbiReference } from "@powerloom/core/src/pbiAdmin";

const SEARCH_DELAY_MS = 200;
const LINK_SEARCH_DELAY_MS = 600;
const LINK_START = /^(?:https?\b|www\.|dev\.azure\.|[\w.-]+\.visualstudio\.com)/i;

/** Text that is a link (or the start of one) rather than words to search for. */
export function looksLikeLink(text: string): boolean {
  const value = text.trim();

  return LINK_START.test(value) || value.includes("://") || /_workitems|workitems\//i.test(value);
}

/** How long to wait after the last keystroke before searching for `text`; null when it is a partial link, which would only list unrelated PBIs.
 *  A recognised link waits longer: its id may still be growing (…/edit/2627 on the way to …/edit/26272). */
export function searchDelayFor(text: string): number | null {
  if (!looksLikeLink(text)) {
    return SEARCH_DELAY_MS;
  }

  return parsePbiReference(text) === null ? null : LINK_SEARCH_DELAY_MS;
}
