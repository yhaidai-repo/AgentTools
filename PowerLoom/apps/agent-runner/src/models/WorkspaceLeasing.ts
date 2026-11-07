import type { WorktreeLeases } from "@powerloom/agents";

// What a writer needs to take its branch's lease: the runner's leases, and the run's stop so a stopped run gives up waiting.
export interface WorkspaceLeasing {
  leases: WorktreeLeases;
  signal?: AbortSignal;
}
