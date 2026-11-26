import type { BranchSourceReader } from "./BranchSourceReader";

/** The reader of a branch of the repo, by its name. */
export type BranchReaderOf = (branch: string) => BranchSourceReader;
