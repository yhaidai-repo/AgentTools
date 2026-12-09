import type { SqlInstanceName } from "../sqllocal/models/SqlInstanceName";

/** On every container, and on its volume: only what carries it is ever listed or touched. Its value is vault/name. */
export const MONGO_LOCAL_LABEL = "powerloom.mongo-local";
export const MONGO_LOCAL_VAULT_LABEL = "powerloom.mongo-local.vault";
export const MONGO_LOCAL_HOST_PORT_LABEL = "powerloom.mongo-local.host-port";
export const MONGO_PORT = 27017;
export const MONGO_USER = "powerloom";
export const REPLICA_SET = "rs0";
export const DATA_FOLDER = "/data/db";

/** The label keys of a stack: its `ownerPrefix` leads them, so one stack's lookups never match another's. */
export function labelKeyOf(ownerPrefix: string): string {
  return `${ownerPrefix}${MONGO_LOCAL_LABEL}`;
}

export function vaultLabelKeyOf(ownerPrefix: string): string {
  return `${ownerPrefix}${MONGO_LOCAL_VAULT_LABEL}`;
}

/** On the container only: the port it publishes on the PC, which stays readable while it is stopped. */
export function hostPortLabelKeyOf(ownerPrefix: string): string {
  return `${ownerPrefix}${MONGO_LOCAL_HOST_PORT_LABEL}`;
}

// The vault's length leads the pair, so no two instances share a name: a dash alone cannot tell vault "a-b" + name "c" from
// vault "a" + name "b-c". "mongo2" keeps the new names apart from the old ones, which are still found by their labels.
function pairOf({ vault, name }: SqlInstanceName): string {
  return `${vault.length}-${vault}-${name}`;
}

export function containerNameOf(ownerPrefix: string, instance: SqlInstanceName): string {
  return `${ownerPrefix}powerloom-mongo2-${pairOf(instance)}`;
}

export function dataVolumeOf(ownerPrefix: string, instance: SqlInstanceName): string {
  return `${ownerPrefix}powerloom-mongo2-data-${pairOf(instance)}`;
}

/** The name instances were given before the vault's length was part of it; it can be shared by two instances. */
export function legacyContainerNameOf(ownerPrefix: string, { vault, name }: SqlInstanceName): string {
  return `${ownerPrefix}powerloom-mongo-${vault}-${name}`;
}

export function legacyDataVolumeOf(ownerPrefix: string, { vault, name }: SqlInstanceName): string {
  return `${ownerPrefix}powerloom-mongo-data-${vault}-${name}`;
}

/** The container names an instance may have: the current one, then the legacy one. */
export function containerNamesOf(ownerPrefix: string, instance: SqlInstanceName): string[] {
  return [containerNameOf(ownerPrefix, instance), legacyContainerNameOf(ownerPrefix, instance)];
}

/** The volume names an instance may have: the current one, then the legacy one. */
export function dataVolumesOf(ownerPrefix: string, instance: SqlInstanceName): string[] {
  return [dataVolumeOf(ownerPrefix, instance), legacyDataVolumeOf(ownerPrefix, instance)];
}
