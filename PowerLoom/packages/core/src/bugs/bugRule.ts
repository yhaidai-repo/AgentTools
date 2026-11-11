// QA reports an implementation bug as a Task under the PBI with [BUG] in its title (user decision 2026-10-09). A bug reported in
// PowerLoom is a work item of type Bug under the PBI instead (user decision 2026-11-11): see loadChildBugs for how both are found.
export const BUG_MARKER = "[BUG]";

export const BUG_WORK_ITEM_TYPE = "Task";

export function isMarkedBug(type: string, title: string): boolean {
  return type === BUG_WORK_ITEM_TYPE && hasBugMarker(title);
}

function hasBugMarker(title: string): boolean {
  return title.toUpperCase().includes(BUG_MARKER);
}
