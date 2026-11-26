import type { HostFolder } from "@powerloom/core";

/** The repos folder as the PC names it and where this container mounts it read-only (REPOS_HOST_ROOT, REPOS_MOUNT), and the person's global git config (GIT_IDENTITY_CONFIG), if mounted. */
export interface PcCheckoutsHost {
  folder: HostFolder;
  userGitConfig: string | null;
}
