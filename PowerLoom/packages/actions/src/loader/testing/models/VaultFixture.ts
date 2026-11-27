import type { ActionLoader } from "../../ActionLoader";
import type { ActionLoaderOptions } from "../../models/ActionLoaderOptions";
import type { ActionLookup } from "../../models/ActionLookup";
import type { VaultActions } from "../../models/VaultActions";
import type { TestAction } from "./TestAction";

export interface VaultFixture {
  /** Holds the vault, the cache and whatever a test puts outside the actions. */
  root: string;
  vault: string;
  /** Writes `actions/<name>/`, replacing the files it names. */
  add(name: string, action?: TestAction): Promise<string>;
  loader(options?: Partial<ActionLoaderOptions>, lookup?: ActionLookup): ActionLoader;
  /** Loads the vault with a loader of its own. */
  load(options?: Partial<ActionLoaderOptions>): Promise<VaultActions>;
  remove(): Promise<void>;
}
