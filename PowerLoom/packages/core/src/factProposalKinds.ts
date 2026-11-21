// The registers a proposed claim can be recommended for, the same words as PowerLoom's ProposalKinds: a proven claim is a fact, a
// defect, bug or risk a known issue, an unresolved decision an open question. The user's button decides where it is written.
export const FACT_PROPOSAL_KINDS = ["fact", "known-issue", "open-question"] as const;

export type FactProposalKind = (typeof FACT_PROPOSAL_KINDS)[number];

export const FACT_KIND_DESCRIPTION = "The register you recommend: fact (default; a claim you proved), known-issue (a defect, bug or risk you found) or open-question (a decision nobody has made). The user sees the three as buttons, yours first, and picks";
