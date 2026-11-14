import type { SandboxWorktree } from "./SandboxWorktree";

export interface OpenSandboxRequest {
  /** Who it belongs to: `powerloom-run-<id>`; the run's end removes it by this name. */
  owner: string;
  /** The service removes it after this long, whatever happens to the run. */
  ttlMinutes: number;
  /** A name from the image catalog (the vault's Configuration → Agents → Sandbox); the catalog's first image when left out. */
  image?: string;
  /** The package cache it shares with every sandbox of the same key (the run's vault): what one run restores, the next
   *  builds from offline. Left out, the sandbox gets a cache of its own, removed with it. */
  packageCache?: string;
  /** The run's git worktree, mounted at the same paths as on the runner (the runner sends it, never the agent). Without it the sandbox holds an empty /workspace only. */
  worktree?: SandboxWorktree;
  /** The run has no repo to copy in (nothing is mounted or uploaded): all of /workspace is a memory-backed filesystem of a fixed size, so what a command writes there cannot fill the host's disk. */
  scratch?: boolean;
}
