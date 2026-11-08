import { vaultsHostRoot } from "@powerloom/core";

// The vaults root on the PC as the Vaults dialog shows it; a generic phrase while the app isn't told it.
export function vaultsRootText(): string {
  return vaultsHostRoot() ?? "the vaults root";
}
