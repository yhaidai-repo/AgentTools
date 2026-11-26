// How a fix task names a linked work item next to its review comment ids (RC-…): `WI-<id>`, as PowerLoom's fix task API writes it (ReviewFixItemIds).
const WORK_ITEM_ID = /^WI-(\d+)$/;

export function workItemEntryId(adoId: number): string {
  return `WI-${adoId}`;
}

// The work item number of a task's entry id; null for a review comment id.
export function workItemNumberOf(entryId: string): number | null {
  const found = WORK_ITEM_ID.exec(entryId);

  return found ? Number(found[1]) : null;
}
