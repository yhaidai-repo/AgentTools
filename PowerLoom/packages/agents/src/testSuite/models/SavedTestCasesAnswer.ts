// What the API answers a save: each case's id in the order sent (null for a refused one), and the cases and results it refused with their reasons.
export interface SavedTestCasesAnswer {
  ids: (string | null)[];
  refused: { index: number; reason: string }[];
  refusedResults: { index: number; reason: string }[];
}
