// The item rules live in core (shared with the task commands); the page path stays here.
export { RESULT_KINDS, isOpen, isResultKind, takesFiles } from "@powerloom/core";

// Where an item's own page is: under its PBI, or on the Tasks page for items without one.
export function itemPath(item: { id: string; pbiId: number | null }): string {
  return item.pbiId === null ? `/tasks/${item.id}` : `/pbis/${item.pbiId}/items/${item.id}`;
}

// Where an item's file downloads: under its PBI, or under its task for items without one.
export function attachmentPath(item: { id: string; pbiId: number | null }, attachmentId: number): string {
  return item.pbiId === null ? `/tasks/${item.id}/attachments/${attachmentId}` : `/pbis/${item.pbiId}/attachments/${attachmentId}`;
}
