// A rollout's thread and the thread that spawned it (a sub-agent's rollout names its parent in its first line).
export interface SpawnLink {
  id: string;
  parent: string;
}
