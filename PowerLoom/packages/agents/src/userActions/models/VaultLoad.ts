import type { VaultActions } from "@powerloom/actions";
import type { Outcome, VaultUserActions } from "@powerloom/core";

/** A vault's load while it runs. */
export interface VaultLoad {
  done: Promise<Outcome<VaultUserActions>>;
  /** What the loader has finished so far. */
  soFar: VaultActions;
}
