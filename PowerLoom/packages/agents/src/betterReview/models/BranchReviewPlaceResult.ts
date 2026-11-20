import type { BranchReviewPlace } from "./BranchReviewPlace";

export type BranchReviewPlaceResult = { place: BranchReviewPlace; problem: null } | { place: null; problem: string };
