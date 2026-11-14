import type { RepoCache } from "@agenttools/runtime";
import type { RunBranchImport } from "../../sandbox/models/RunBranchImport";

/** The part of the repo cache that taking a cut-off run's branch needs. */
export type LeftoverRunCache = RunBranchImport & Pick<RepoCache, "removeRunRepo" | "noteFailedRunImport" | "parkRunImport">;
