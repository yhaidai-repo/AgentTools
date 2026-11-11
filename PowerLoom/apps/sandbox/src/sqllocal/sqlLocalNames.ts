import type { SqlInstanceName } from "./models/SqlInstanceName";
import type { SqlLocalOutcome } from "./models/SqlLocalOutcome";
import { refuse, succeed } from "./outcomes";

/** On every container, and on its volumes: only what carries it is ever listed or touched. Its value is vault/name. */
export const SQL_LOCAL_LABEL = "powerloom.sql-local";
export const SQL_LOCAL_VAULT_LABEL = "powerloom.sql-local.vault";
export const SQL_LOCAL_HOST_PORT_LABEL = "powerloom.sql-local.host-port";
export const SQL_PORT = 1433;
export const SQL_USER = "sa";
export const DATA_FOLDER = "/var/opt/mssql";
export const DATA_FILES_FOLDER = "/var/opt/mssql/data";
export const BACKUP_FOLDER = "/var/opt/mssql/backup";

const NAME_PATTERN = /^[a-z0-9][a-z0-9-]{0,30}$/;
const MAX_ECHOED_CHARS = 40;

export function validateInstance(vault: string, name: string): SqlLocalOutcome<SqlInstanceName> {
  const invalid = [vault, name].find((part) => !NAME_PATTERN.test(part));

  return invalid === undefined ? succeed({ vault, name }) : refuse(400, invalidName(invalid));
}

export function validateVault(vault: string): SqlLocalOutcome<string> {
  return NAME_PATTERN.test(vault) ? succeed(vault) : refuse(400, invalidName(vault));
}

function invalidName(name: string): string {
  return `"${name.slice(0, MAX_ECHOED_CHARS)}" is not a valid vault or instance name: lowercase letters, digits and dashes, 1 to 31 characters, starting with a letter or digit`;
}

/** The label keys of a stack: its `ownerPrefix` leads them, so one stack's lookups never match another's. */
export function labelKeyOf(ownerPrefix: string): string {
  return `${ownerPrefix}${SQL_LOCAL_LABEL}`;
}

export function vaultLabelKeyOf(ownerPrefix: string): string {
  return `${ownerPrefix}${SQL_LOCAL_VAULT_LABEL}`;
}

/** On the container only: the port it publishes on the PC, which stays readable while it is stopped. */
export function hostPortLabelKeyOf(ownerPrefix: string): string {
  return `${ownerPrefix}${SQL_LOCAL_HOST_PORT_LABEL}`;
}

export function containerNameOf(ownerPrefix: string, { vault, name }: SqlInstanceName): string {
  return `${ownerPrefix}powerloom-sql-${vault}-${name}`;
}

export function dataVolumeOf(ownerPrefix: string, { vault, name }: SqlInstanceName): string {
  return `${ownerPrefix}powerloom-sql-data-${vault}-${name}`;
}

export function backupVolumeOf(ownerPrefix: string, { vault, name }: SqlInstanceName): string {
  return `${ownerPrefix}powerloom-sql-backup-${vault}-${name}`;
}

export function labelValueOf({ vault, name }: SqlInstanceName): string {
  return `${vault}/${name}`;
}

/** The instance a label value names; null for a value that isn't vault/name. */
export function instanceOfLabel(value: string | undefined): SqlInstanceName | null {
  const [vault, name, ...rest] = (value ?? "").split("/");
  const valid = rest.length === 0 && vault !== undefined && name !== undefined && validateInstance(vault, name).ok;

  return valid ? { vault, name } : null;
}
