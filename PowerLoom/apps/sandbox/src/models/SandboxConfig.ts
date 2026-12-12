// The service's settings, from its environment (docker-compose.yml): every container gets the same image and limits.
export interface SandboxConfig {
  token: string;
  port: number;
  /** The Docker API, normally the socket proxy: tcp://host:port. */
  dockerHost: string;
  dockerPort: number;
  /** A Docker runtime such as runsc (gVisor); null = Docker's default. */
  runtime: string | null;
  cpus: number;
  memoryMb: number;
  pidsLimit: number;
  /** The workspace's size cap: commands are refused once it is passed. */
  diskMb: number;
  tmpMb: number;
  maxCommandMs: number;
  maxSessions: number;
  /** The internal network restore containers join; its only way out is the egress proxy. Null = no restores. */
  egressNetwork: string | null;
  /** The egress proxy as the restore containers reach it, e.g. http://sandbox-egress:3128. */
  proxyUrl: string;
  restoreTimeoutMs: number;
  /** Shared with the egress proxy: signs each restore's pass with its vault's hosts. Null = the proxy's fixed list. */
  proxySecret: string | null;
  /** sandbox-images.json, the images a vault may pick; null = the general image only. */
  imageCatalogPath: string | null;
  /** The stack's owner prefix (POWERLOOM_OWNER_PREFIX; empty for the live stack): marks what the service makes and bounds what its start removes. */
  ownerPrefix: string;
  /** The repo-cache volume a run's worktree is mounted from (subpaths of it, at the same paths as on the runner); null = no worktree mounts. */
  worktreeVolume: string | null;
  /** Where that volume is mounted on the runner (REPO_CACHE_ROOT), and so in a sandbox. */
  worktreeRoot: string;
  /** A vault's shared package cache over this many gigabytes is reset (removed, so the vault's next sandbox starts a new one) while no sandbox of its vault is open. */
  packageCacheMaxGb: number;
  /** A shared package cache none of whose files was written or read for this many days is removed. */
  packageCacheIdleDays: number;
  /** The compose project the service runs in, put on its containers so they group with it; null = outside compose. */
  composeProject: string | null;
}
