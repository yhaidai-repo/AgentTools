import type { ItemRow } from "../models/ItemRow";
import type { SuiteRunState } from "./models/SuiteRunState";

const BUILD_MAX = 200;
const COMMIT_LENGTH = 10;
const DEPLOYED = "the deployed build";

// What a result line names as the build under test: what the block says, else the branch (at the commit read, when the run read one repo), else the commit, else
// the deployed build.
export function suiteBuild(task: ItemRow, state: SuiteRunState, commits: Record<string, string>): string {
  if (state.scope.build) {
    return state.scope.build.slice(0, BUILD_MAX);
  }

  const branch = (task.data as { branch?: string } | null)?.branch;
  const shortCommits = Object.values(commits).map((commit) => commit.slice(0, COMMIT_LENGTH));
  const commit = shortCommits.length === 1 ? shortCommits[0] : null;

  return (branch ? [branch, commit].filter(Boolean).join(" @ ") : commit ?? DEPLOYED).slice(0, BUILD_MAX);
}
