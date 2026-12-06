// A change to one case: what is sent replaces that part, what is left out stays. `activate` makes a Draft case Active. `basedOn` is the
// version the caller read (another version now is refused); `byAgent` marks a run's change, which redrafts an Active case it edits.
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
  basedOn?: string;
  byAgent?: boolean;
}
