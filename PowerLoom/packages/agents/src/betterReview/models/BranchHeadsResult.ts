import type { BranchHeads } from "./BranchHeads";

export type BranchHeadsResult = { heads: BranchHeads; problem: null } | { heads: null; problem: string };
