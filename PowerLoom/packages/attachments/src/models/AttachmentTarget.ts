// What an upload belongs to: a PBI, an item (the task it is for, the question it answers) or both, optionally the linked
// document it replaces.
export interface AttachmentTarget {
  adoId: number | null;
  itemId: string | null;
  sourceUrl: string | null;
  /** Who stored it: the user (default), the worker fetching a linked document, or an agent's notes on a web page. */
  origin?: "upload" | "ado" | "confluence" | "agent";
  /** The linked page's version when fetched (Confluence). */
  sourceVersion?: number | null;
}
