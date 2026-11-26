/** Where a branch is read from for a review or a build: PowerLoom's own copy (its clone, or origin) or a person's checkout on the PC, the commit read (a snapshot
 *  commit when uncommitted edits are in it), and what to tell the reader about it. */
export interface BranchSource {
  kind: "runner" | "pc";
  commit: string;
  notes: string[];
}
