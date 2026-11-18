import type { RepoCommandEntry } from "./RepoCommandEntry";

// The build and test commands of a vault's repos (vault setting `repoCommands`), keyed by the repo's name as the repo
// catalogue lists it: what the implementation agent's GSD runs as workflow.build_command and workflow.test_command,
// and the sandbox setup of the repo (restore targets, sibling repos, areas).
export interface RepoCommandSettings {
  repos: Record<string, RepoCommandEntry>;
}
