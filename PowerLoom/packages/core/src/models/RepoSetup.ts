import type { RepoArea } from "./RepoArea";
import type { RepoCheck } from "./RepoCheck";

// What a repo needs besides a build and a test command to build in the run's sandbox (repo_saveCommands): the solution the repo's own restore
// targets, the sibling repos of the vault's catalogue its solutions reference next to it (`..\PVS.Shared\x.csproj`), and the areas with a solution of their own; and the check commands a review runs to read warnings.
export interface RepoSetup {
  restore: string | null;
  siblings: string[];
  areas: RepoArea[];
  checks: RepoCheck[];
}
