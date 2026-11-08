import type { BackupRequest } from "./models/BackupRequest";
import type { RestoreRequest } from "./models/RestoreRequest";
import type { SqlInstanceName } from "./models/SqlInstanceName";
import type { SqlLocalOutcome } from "./models/SqlLocalOutcome";
import { refuse, succeed } from "./outcomes";
import { validateDatabase } from "./sqlIdentifiers";
import { validateInstance } from "./sqlLocalNames";

type Body = Record<string, unknown>;

const MAX_LABEL_CHARS = 100;

export function provisionRequest(body: Body): SqlLocalOutcome<SqlInstanceName> {
  const vault = requiredText(body, "vault");
  const name = requiredText(body, "name");

  if (!vault.ok) {
    return vault;
  }

  return name.ok ? validateInstance(vault.value, name.value) : name;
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

function requiredText(body: Body, key: string): SqlLocalOutcome<string> {
  const value = body[key];

  return typeof value === "string" && value.length > 0 ? succeed(value) : refuse(400, `"${key}" is required: a non-empty string`);
}

function optionalText(body: Body, key: string): SqlLocalOutcome<string | undefined> {
  const value = body[key];

  if (value === undefined || value === null) {
    return succeed(undefined);
  }

  return typeof value === "string" ? succeed(value) : refuse(400, `"${key}" must be a string`);
}
