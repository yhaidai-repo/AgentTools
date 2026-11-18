import type { RepoSetup } from "@powerloom/core";

// The vault's sandbox setup per repo (KI-020), by the repo's folder name in lower case, the name the run's repo tools and the sandbox use.
export type RepoSetups = Record<string, RepoSetup>;
