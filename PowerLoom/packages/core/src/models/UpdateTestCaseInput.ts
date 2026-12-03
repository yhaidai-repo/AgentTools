// A change to one case: what is sent replaces that part, what is left out stays. `activate` makes a Draft case Active.
export interface UpdateTestCaseInput {
  repo: string;
  id: string;
  title?: string;
  criterion?: string;
  source?: string;
  steps?: string[];
  data?: string;
  expected?: string;
  activate?: boolean;
  changeReason: string;
}
