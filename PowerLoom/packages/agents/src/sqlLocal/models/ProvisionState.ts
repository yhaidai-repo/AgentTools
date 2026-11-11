import type { SqlConnectionSettings } from "@powerloom/core";

// What exists of a server being provisioned.
export interface ProvisionState {
  /** The container exists already (it is adopted, not created). */
  existed: boolean;
  /** The vault's Local SQL connection of that name, if it is registered. */
  registered: SqlConnectionSettings | undefined;
}
