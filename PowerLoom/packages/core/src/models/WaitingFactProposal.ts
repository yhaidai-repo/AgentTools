// A fact proposal still waiting for the user, as an agent's first message lists it so it is not proposed again.
export interface WaitingFactProposal {
  id: string;
  project: string;
  /** The register the proposer recommended: fact, known-issue or open-question. */
  kind: string;
  claim: string;
}
