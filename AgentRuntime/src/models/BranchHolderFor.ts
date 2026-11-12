import type { BranchHolder } from "./BranchHolder";
import type { RefSnapshot } from "./RefSnapshot";

/** The branch holder of one recorded run's repo. */
export type BranchHolderFor = (snapshot: RefSnapshot) => BranchHolder;
