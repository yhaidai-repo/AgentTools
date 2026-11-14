// The question the user answers to confirm a proposed fact; `existing` when the same proposal was still waiting.
export interface ProposedFact {
  itemId: string;
  existing: boolean;
}
