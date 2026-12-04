// A case a person or chat adds: Active, origin hand. `featureNotes` (vault paths) are needed only for a feature that has no note yet.
export interface AddTestCaseInput {
  repo: string;
  feature: string;
  featureNotes?: string[];
  title: string;
  criterion: string;
  source: string;
  steps: string[];
  data?: string;
  expected: string;
}
