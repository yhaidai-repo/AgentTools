import type { SpawnLink } from "./SpawnLink";

// The rollout of a thread another thread spawned, with the link its first line makes.
export interface SpawnedRollout {
  link: SpawnLink;
  path: string;
}
