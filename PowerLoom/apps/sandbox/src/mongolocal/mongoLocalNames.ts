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

export function containerNameOf(ownerPrefix: string, { vault, name }: SqlInstanceName): string {
  return `${ownerPrefix}powerloom-mongo-${vault}-${name}`;
}

export function dataVolumeOf(ownerPrefix: string, { vault, name }: SqlInstanceName): string {
  return `${ownerPrefix}powerloom-mongo-data-${vault}-${name}`;
}
