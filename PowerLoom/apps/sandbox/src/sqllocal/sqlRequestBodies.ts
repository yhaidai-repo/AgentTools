import type { BackupRequest } from "./models/BackupRequest";
import type { ProvisionRequest } from "./models/ProvisionRequest";
import type { PublishRequest } from "./models/PublishRequest";
import type { SqlPortWish } from "./models/SqlPortWish";
import type { RestoreRequest } from "./models/RestoreRequest";
import type { SqlLocalOutcome } from "./models/SqlLocalOutcome";
import { refuse, succeed } from "./outcomes";
import { validateDatabase } from "./sqlIdentifiers";
import { validateInstance } from "./sqlLocalNames";

type Body = Record<string, unknown>;

const MAX_LABEL_CHARS = 100;
const MIN_MEMORY_MB = 1024;
const MAX_MEMORY_MB = 131072;
const MIN_HOST_PORT = 1024;
const MAX_HOST_PORT = 65535;

export function provisionRequest(body: Body): SqlLocalOutcome<ProvisionRequest> {
  const vault = requiredText(body, "vault");
  const name = requiredText(body, "name");
  const memoryMb = optionalMemory(body);
  const port = portWish(body);

  if (!vault.ok) {
    return vault;
  }

  if (!name.ok) {
    return name;
  }

  if (!memoryMb.ok) {
    return memoryMb;
  }

  if (!port.ok) {
    return port;
  }

  const instance = validateInstance(vault.value, name.value);

  return instance.ok ? succeed({ instance: instance.value, memoryMb: memoryMb.value, port: port.value }) : instance;
}

export function publishRequest(body: Body, vault: string, name: string): SqlLocalOutcome<PublishRequest> {
  const port = portWish(body);
  const instance = validateInstance(vault, name);

  if (!port.ok) {
    return port;
  }

  return instance.ok ? succeed({ instance: instance.value, port: port.value }) : instance;
}

export function backupRequest(body: Body): SqlLocalOutcome<BackupRequest> {
  const database = requiredDatabase(body, "database");
  const label = optionalText(body, "label");

  if (!database.ok) {
    return database;
  }

  if (!label.ok) {
    return label;
  }

  return label.value !== undefined && label.value.length > MAX_LABEL_CHARS ? refuse(400, `"label" is longer than ${MAX_LABEL_CHARS} characters`) : succeed({ database: database.value, label: label.value });
}

export function restoreRequest(body: Body): SqlLocalOutcome<RestoreRequest> {
  const backup = requiredText(body, "backup");
  const database = requiredDatabase(body, "database");
  const asDatabase = optionalText(body, "asDatabase");

  if (!backup.ok) {
    return backup;
  }

  if (!database.ok) {
    return database;
  }

  return asDatabase.ok ? succeed({ backup: backup.value, database: database.value, asDatabase: asDatabase.value }) : asDatabase;
}

export function resetRequest(body: Body): SqlLocalOutcome<string> {
  return requiredDatabase(body, "database");
}

function requiredDatabase(body: Body, key: string): SqlLocalOutcome<string> {
  const text = requiredText(body, key);

  return text.ok ? validateDatabase(text.value, key) : text;
}

export function requiredText(body: Body, key: string): SqlLocalOutcome<string> {
  const value = body[key];

  return typeof value === "string" && value.length > 0 ? succeed(value) : refuse(400, `"${key}" is required: a non-empty string`);
}

// The container's memory limit in MB (Configuration → Data → Local SQL); left out, the service's own limit applies.
export function optionalMemory(body: Body): SqlLocalOutcome<number | undefined> {
  const value = body.memoryMb;

  if (value === undefined || value === null) {
    return succeed(undefined);
  }

  const isValid = typeof value === "number" && Number.isInteger(value) && value >= MIN_MEMORY_MB && value <= MAX_MEMORY_MB;

  return isValid ? succeed(value) : refuse(400, `"memoryMb" must be a whole number from ${MIN_MEMORY_MB} to ${MAX_MEMORY_MB}`);
}

// "hostPort": the loopback port to publish, which must be free; "preferredHostPort": the one to try first when none is named.
// Left out, one of the configured range is chosen.
export function portWish(body: Body): SqlLocalOutcome<SqlPortWish> {
  const hostPort = optionalHostPort(body, "hostPort");
  const preferredHostPort = optionalHostPort(body, "preferredHostPort");

  if (!hostPort.ok) {
    return hostPort;
  }

  return preferredHostPort.ok ? succeed({ hostPort: hostPort.value, preferredHostPort: preferredHostPort.value }) : preferredHostPort;
}

function optionalHostPort(body: Body, key: string): SqlLocalOutcome<number | undefined> {
  const value = body[key];

  if (value === undefined || value === null) {
    return succeed(undefined);
  }

  const isValid = typeof value === "number" && Number.isInteger(value) && value >= MIN_HOST_PORT && value <= MAX_HOST_PORT;

  return isValid ? succeed(value) : refuse(400, `"${key}" must be a whole number from ${MIN_HOST_PORT} to ${MAX_HOST_PORT}`);
}

function optionalText(body: Body, key: string): SqlLocalOutcome<string | undefined> {
  const value = body[key];

  if (value === undefined || value === null) {
    return succeed(undefined);
  }

  return typeof value === "string" ? succeed(value) : refuse(400, `"${key}" must be a string`);
}
