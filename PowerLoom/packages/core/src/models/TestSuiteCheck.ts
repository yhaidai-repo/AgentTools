// What `testSuite.check` finds in one repo's suite, by code; it changes nothing.
export interface TestSuiteCheck {
  /** The repo's test-case folder key. */
  repo: string;
  notes: number;
  cases: number;
  /** Non-retired cases of one feature with the same title (case and punctuation set aside). */
  duplicateTitles: { feature: string; title: string; ids: string[] }[];
  /** An id used in more than one note. */
  duplicateIds: { id: string; paths: string[] }[];
  /** `[[note]]` links in a case's Source that no note of the vault answers to. */
  missingSources: { id: string; note: string }[];
  /** Feature notes a note lists that don't exist. */
  missingFeatureNotes: { feature: string; path: string }[];
  /** Active cases that have never run. */
  neverRun: { id: string; feature: string; title: string }[];
  /** Features whose note lists no feature notes. */
  featuresWithoutNotes: string[];
}
