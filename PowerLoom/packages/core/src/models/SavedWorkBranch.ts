// A work branch set by hand: the item's new and earlier branch, the items under it that shared the earlier one and moved with it, and the
// base it starts from now (null: the repo's base, or a question for a hot-fix).
export interface SavedWorkBranch {
  adoId: number;
  branch: string;
  previousBranch: string | null;
  movedChildren: number[];
  base: string | null;
}
