import type { UserActionBuildError } from "@powerloom/core";
import type { CustomActionRow } from "./CustomActionRow";

/** One vault's part of the Config form's Custom actions group (in its Access section). */
export interface CustomActionVault {
  vault: string;
  /** How long ago a host loaded the vault's actions; null for a vault none has loaded. */
  loadedAgo: string | null;
  rows: CustomActionRow[];
  errors: UserActionBuildError[];
}
