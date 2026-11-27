export const PROPOSAL_TYPES = ["issue", "question", "www", "duplicate", "none"] as const;

export type ProposalType = (typeof PROPOSAL_TYPES)[number];
