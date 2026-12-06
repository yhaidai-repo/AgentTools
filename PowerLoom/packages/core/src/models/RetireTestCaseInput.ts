// A case taken out of use, with the reason and the case that now covers it, when there is one. `byAgent` marks a run's retirement, which
// may take only a Draft an agent wrote.
export interface RetireTestCaseInput {
  repo: string;
  id: string;
  reason: string;
  replacedBy?: string;
  byAgent?: boolean;
}
