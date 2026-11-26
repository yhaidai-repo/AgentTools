import type { ResolvedRef } from "@agenttools/runtime";
import type { BranchSource } from "./BranchSource";

/** Reads a branch with Read PC checkouts ticked, given PowerLoom's copy of it as the repo tools read it (null when it has none): see readBranchSource. */
export type BranchSourceReader = (runner: ResolvedRef | null) => Promise<BranchSource | null>;
