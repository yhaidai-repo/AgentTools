// The review a fix task's note belongs to and the comment (RC-…) and linked work item (WI-…) ids it lists.
export interface FixNote {
  prId: number;
  entryIds: string[];
}
