// A work branch set by hand: the item's new and earlier branch, and the items under it that shared the earlier one and moved with it.
export interface SavedWorkBranch {
  adoId: number;
  branch: string;
  previousBranch: string | null;
  movedChildren: number[];
}
