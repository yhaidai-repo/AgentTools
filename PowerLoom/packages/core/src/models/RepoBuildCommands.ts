import type { BuildCommands } from "@powerloom/db";
import type { RepoSetup } from "./RepoSetup";

// One catalogue repo's saved build and test commands and sandbox setup (repo_saveCommands' answer).
export interface RepoBuildCommands extends BuildCommands, RepoSetup {
  repo: string;
}
