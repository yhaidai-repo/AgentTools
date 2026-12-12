// A document of a PBI an agent should have read before it hands the PBI on: an upload, or a linked Confluence page.
export interface PbiDocument {
  /** ATT-<n> of an upload (a Confluence page stored as one included), else the page's link. */
  ref: string;
  label: string;
  /** False for an image or binary: it can only be named as not read. */
  hasText: boolean;
  url: string | null;
  title: string | null;
}
