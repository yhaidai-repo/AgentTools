/** The task a Coordinator's review tools work for: its PBI and vault decide which reviews are its execution's. */
export interface ReviewScopeTask {
  pbiId: number | null;
  vault: string;
}
