import type { BuildCommands } from "@powerloom/db";
import type { RepoArea } from "./RepoArea";
import type { RepoCheck } from "./RepoCheck";

// One repo's entry in the vault setting `repoCommands`: its build and test commands, and what the sandbox needs besides (RepoSetup); each part left out when it is not set.
export interface RepoCommandEntry extends Partial<BuildCommands> {
  restore?: string;
  siblings?: string[];
  areas?: RepoArea[];
  checks?: RepoCheck[];
}
