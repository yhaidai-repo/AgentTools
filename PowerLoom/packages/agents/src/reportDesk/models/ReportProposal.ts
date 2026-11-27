import type { ProposalType } from "./ProposalType";

// The received report's `proposal` (jsonb): the backend's approval reads exactly these names.
export interface ReportProposal {
  type: ProposalType;
  title: string;
  text: string;
  default: string[];
  options: string[];
  fault?: "Human" | "Agent";
  planned?: string;
  happened?: string;
  duplicateOf?: string;
  reason?: string;
}
