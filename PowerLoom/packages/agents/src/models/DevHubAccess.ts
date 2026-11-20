import type { DevHubClient } from "@powerloom/devhub";

// The run's vault's DevHub while the vault's switch is on: DevHub client and where it points.
export interface DevHubAccess {
  client: DevHubClient;
  url: string;
  /** The vault's "Build unpushed PowerLoom branches on this PC": start_stack may send a branch only the runner has to DevHub. Off unless a person turned it on. */
  buildUnpushedBranches: boolean;
}
