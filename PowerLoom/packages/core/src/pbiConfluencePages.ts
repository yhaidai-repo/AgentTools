import { confluencePageId } from "@powerloom/confluence";
import { linkedDocumentKind } from "./urls";

// A link PowerLoom can list as a Confluence page: a Confluence Cloud link with a page id.
export function confluencePageProblem(url: string): string | null {
  const isConfluence = URL.canParse(url) && linkedDocumentKind(url) === "confluence";

  return isConfluence && confluencePageId(url) ? null : `not a Confluence page link (…/wiki/spaces/<space>/pages/<id>/…): ${url}`;
}

// The title in a page link (`…/pages/<id>/Account+Credit+-+X`), for pages added without one.
export function pageTitleFromUrl(url: string): string {
  const slug = new URL(url).pathname.split("/").filter(Boolean).at(-1) ?? "";

  return /^\d+$/.test(slug) ? "Confluence page" : safeDecode(slug.replaceAll("+", " "));
}

// A malformed %-escape in a pasted link shouldn't fail the save; the raw text is a good enough title then.
function safeDecode(text: string): string {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
}
