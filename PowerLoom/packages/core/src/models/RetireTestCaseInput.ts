// A case taken out of use, with the reason and the case that now covers it, when there is one.
export interface RetireTestCaseInput {
  repo: string;
  id: string;
  reason: string;
  replacedBy?: string;
}
