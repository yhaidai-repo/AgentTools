import { z } from "zod";
import type { OutsideToolResult } from "../models/OutsideToolResult";
import { failure } from "../sandbox/sandboxResults";
import { guardReplacement } from "./activityGuard";
import type { SqlLocalEnvironment } from "./models/SqlLocalEnvironment";
import { databaseInput, instanceInput } from "./sqlLocalInputs";
import { restoreText } from "./sqlLocalResults";
import { defineSqlLocalTool } from "./sqlLocalTool";

interface BackupInput {
  name: string;
  database: string;
  label?: string;
}

interface RestoreInput {
  name: string;
  backup: string;
  database: string;
  asDatabase?: string;
}

interface ResetInput {
  name: string;
  database: string;
}

const TEMPLATE = "template";

export function backupTool(env: SqlLocalEnvironment) {
  return defineSqlLocalTool(env, {
    name: "sql_local_backup",
    description: "Back up a database of a local SQL Server (a manual backup, kept until removed). Take one before a change you may want to undo; sql_local_restore brings it back.",
    input: { name: instanceInput, database: databaseInput, label: z.string().trim().min(1).max(100).optional().describe("What the backup is for, e.g. before the cleanup script") },
    instance: (value) => value.name,
    request: (value) => `backup ${value.database}${value.label ? ` (${value.label})` : ""}`,
    handler: (value, environment) => backup(environment, value),
  });
}

async function backup(env: SqlLocalEnvironment, value: BackupInput): Promise<OutsideToolResult> {
  const answer = await env.access.client.createSqlBackup(env.context.vault, value.name, { database: value.database, label: value.label });

  return answer.ok ? { text: `Backed up ${value.database} on ${value.name} as ${answer.value.id} (${answer.value.kind}, ${answer.value.sizeBytes} bytes).` } : failure(answer);
}

export function restoreTool(env: SqlLocalEnvironment) {
  return defineSqlLocalTool(env, {
    name: "sql_local_restore",
    description: `Restore a backup of a local SQL Server: over the database (an automatic backup of what it replaces is taken first, and the answer lists what was discarded), or, with asDatabase, as a new database next to it, replacing nothing (to analyse an earlier state). \`backup\` is a backup id from sql_local_list, or the word ${TEMPLATE}. Replacing is refused while another agent holds a claim on the server (sql_local_claim) or wrote to it in the last 15 minutes (sql_local_status shows who); a copy is not. In a chat, say what will be replaced and get the user's go-ahead first.`,
    input: {
      name: instanceInput,
      backup: z.string().trim().min(1).describe(`A backup id (sql_local_list with name=<server>), or ${TEMPLATE} for the one the last load took`),
      database: databaseInput.describe("The database the backup belongs to, e.g. Shop"),
      asDatabase: z.string().trim().min(1).optional().describe("Restore under this new database name instead of replacing `database`"),
    },
    destructive: true,
    instance: (value) => value.name,
    request: (value) => `restore ${value.backup} of ${value.database}${value.asDatabase ? ` as ${value.asDatabase}` : ""}`,
    handler: (value, environment) => restore(environment, value),
  });
}

async function restore(env: SqlLocalEnvironment, value: RestoreInput): Promise<OutsideToolResult> {
  const blocked = value.asDatabase ? null : await guardReplacement(env, value.name, "restore");

  if (blocked) {
    return blocked;
  }

  const answer = await env.access.client.restoreSql(env.context.vault, value.name, { backup: value.backup, database: value.database, asDatabase: value.asDatabase });

  return answer.ok ? restoreText(`Backup ${value.backup}`, answer.value) : failure(answer);
}

export function resetTool(env: SqlLocalEnvironment) {
  return defineSqlLocalTool(env, {
    name: "sql_local_reset",
    description: "Reset a database of a local SQL Server to its template (the state the last sql_local_load left): everything changed since is discarded, after an automatic backup that the answer names, with what it discarded per table. Refused while another agent holds a claim on the server (sql_local_claim) or wrote to it in the last 15 minutes (sql_local_status shows who). In a chat, say what will be discarded and get the user's go-ahead first.",
    input: { name: instanceInput, database: databaseInput },
    destructive: true,
    instance: (value) => value.name,
    request: (value) => `reset ${value.database} to the template`,
    handler: (value, environment) => reset(environment, value),
  });
}

async function reset(env: SqlLocalEnvironment, value: ResetInput): Promise<OutsideToolResult> {
  const blocked = await guardReplacement(env, value.name, "reset");

  if (blocked) {
    return blocked;
  }

  const answer = await env.access.client.resetSql(env.context.vault, value.name, value.database);

  return answer.ok ? restoreText("The template", answer.value) : failure(answer);
}
