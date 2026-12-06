// A case a person, chat or agent adds: Active, origin hand, unless draft is true; an agent's case (origin agent) is always a Draft.
// `featureNotes` (vault paths) are needed only for a feature that has no note yet.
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
  draft?: boolean;
  origin?: "agent" | "hand";
}
