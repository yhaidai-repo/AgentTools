import type { FactProposalInput } from "./FactProposalInput";

// A proposal as fact.propose takes it: a run's call names no vault.
export interface ProposeFactInput extends FactProposalInput {
  vault?: string;
}
