import type { Outcome } from "./Outcome";
import type { VaultUserActions } from "./VaultUserActions";

// The vaults' user actions, as the host that can build them loads them.
export interface UserActionCatalog {
  /**
   * The vault's actions as its folder holds them now, and the ones that can't be loaded; a broken one doesn't stop the
   * others. Answers after at most the wait: a load that isn't done by then is marked as still building and goes on.
   */
  within(vault: string, waitMilliseconds: number): Promise<Outcome<VaultUserActions>>;
}
