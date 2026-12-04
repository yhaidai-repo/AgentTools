// The text of a planned case the suite compares with a saved case.
export interface PlannedText {
  title: string;
  criterion: string;
  steps: string[];
  data: string;
  expected: string;
  source?: string | null;
}

