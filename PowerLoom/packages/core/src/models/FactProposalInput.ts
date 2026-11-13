import type { RecordWorkContext } from "@powerloom/vault";

// A fact an agent or a chat proposes: the project key, the claim (one short line), where it was checked and the days until it is
// re-checked (the vault's period when left out). The user confirms; nothing is written until then.
export interface FactProposalInput {
  context?: RecordWorkContext;
  project: string;
  claim: string;
  checkedIn?: string;
  recheckDays?: number;
  /** The proposing agent run, when an agent proposes. */
  runId?: number;
}
