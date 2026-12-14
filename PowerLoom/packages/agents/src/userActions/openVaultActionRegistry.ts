import type { ActionLoader } from "@powerloom/actions/loader";
import type { PowerLoomDb } from "@powerloom/db";
import type { DepsEnv } from "../deps/models/DepsEnv";
import { builtInLookup } from "./builtInLookup";
import { VaultActionRegistry } from "./VaultActionRegistry";

/** Null while the host has no folder to build into: it then loads no user actions. */
export function openVaultActionRegistry(db: PowerLoomDb, builds: DepsEnv["actionBuilds"]): VaultActionRegistry | null {
  return builds ? new VaultActionRegistry(db, loaderOnFirstUse(builds)) : null;
}

// The loader checks sources with the TypeScript compiler, so it is imported when a vault's actions are first loaded.
function loaderOnFirstUse(builds: NonNullable<DepsEnv["actionBuilds"]>): Pick<ActionLoader, "load"> {
  let loader: Promise<ActionLoader> | undefined;
  const create = () => import("@powerloom/actions/loader").then(({ ActionLoader }) => new ActionLoader(builtInLookup, builds));

  return { load: async (vaultFolder, progress) => (await (loader ??= create())).load(vaultFolder, progress) };
}
