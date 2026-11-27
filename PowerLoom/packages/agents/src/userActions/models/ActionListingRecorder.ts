import type { VaultUserActions } from "@powerloom/core";

/** Keeps what a vault's load gave for the pages that load no actions; never fails the load. */
export type ActionListingRecorder = (vault: string, loaded: VaultUserActions) => Promise<void>;
