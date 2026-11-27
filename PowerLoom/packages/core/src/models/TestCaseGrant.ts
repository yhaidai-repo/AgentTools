import type { Outcome } from "./Outcome";

// Azure DevOps Test Cases as a session granted Azure DevOps reads them: logged like every outside read.
export interface TestCaseGrant {
  /** The PBI a run reads; absent in a chat, which names one on each call. */
  ownPbiId?: number;
  /** Reads the PBI's Test Cases from Azure DevOps, saves them to the PBI and lists them. */
  read(pbiId: number): Promise<Outcome<{ text: string }>>;
}
