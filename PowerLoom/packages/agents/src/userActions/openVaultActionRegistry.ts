import { ActionLoader } from "@powerloom/actions";
import type { PowerLoomDb } from "@powerloom/db";
import type { DepsEnv } from "../deps/models/DepsEnv";
import { builtInEffectOf } from "./builtInEffectOf";
import { VaultActionRegistry } from "./VaultActionRegistry";

/** Null while the host has no folder to build into: it then loads no user actions. */
export function openVaultActionRegistry(db: PowerLoomDb, builds: DepsEnv["actionBuilds"]): VaultActionRegistry | null {
  return builds ? new VaultActionRegistry(db, new ActionLoader({ effectOf: builtInEffectOf }, builds)) : null;
}
