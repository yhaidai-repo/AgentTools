import type { DevHubState } from "@powerloom/core";

// What the dashboard knows of DevHub for a vault: whether it answers right now, and whether the vault has it switched on.
export interface VaultDevHub {
  state: DevHubState;
  isUsed: boolean;
}
