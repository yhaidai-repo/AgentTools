import type { BacklogRow } from "./BacklogRow";

// A PBI with its child items, as the Backlog groups them (user decision 2026-10-09); a child item with children of its
// own is a group too, to any depth. A parent that doesn't match the status filter is shown only as the context of a
// descendant that does.
export interface BacklogGroup {
  parent: BacklogRow;
  parentMatches: boolean;
  children: BacklogGroup[];
}
