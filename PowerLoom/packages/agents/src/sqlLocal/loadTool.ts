import { z } from "zod";
import type { OutsideToolResult } from "../models/OutsideToolResult";
import { failure } from "../sandbox/sandboxResults";
import type { SqlLocalEnvironment } from "./models/SqlLocalEnvironment";
import type { TarEntry } from "./models/TarEntry";
import { databaseInput, instanceInput } from "./sqlLocalInputs";
import { loadText } from "./sqlLocalResults";
import { defineSqlLocalTool } from "./sqlLocalTool";
import { readSnapshotFolder, resolveSnapshotFolder, SNAPSHOT_ROOT } from "./snapshotFolder";
import { tarOf } from "./tarArchive";

interface LoadInput {
  name: string;
  database: string;
  snapshot: string;
}

const input = {
  name: instanceInput,
  database: databaseInput.describe("The database to load into on that server; it is created when missing and its tables are replaced by the snapshot's"),
  snapshot: z.string().trim().min(1).describe(`The snapshot to load: a manifest name (its newest export, e.g. shop) or an export folder of the vault (e.g. ${SNAPSHOT_ROOT}/shop/20261108T101500Z)`),
};

export function loadTool(env: SqlLocalEnvironment) {
  return defineSqlLocalTool(env, {
    name: "sql_local_load",
    description: "Load a SQL snapshot of the vault (written by the snapshot export: 01-schema-pre.sql, 02-data, 03-schema-post.sql) into a database of a local SQL Server, in that order, and report the loaded row count of every table against the snapshot's. The database is created when missing. A successful load becomes the server's template (what sql_local_reset restores); a load with schema or data errors stops and takes none. Loading over a database that has data replaces it: take a sql_local_backup first when it matters. In a chat, say what it will load and get the user's go-ahead first.",
    input,
    destructive: true,
    instance: (value) => value.name,
    request: (value) => `load ${value.snapshot} into ${value.database}`,
    handler: (value, environment) => load(environment, value),
  });
}

async function load(env: SqlLocalEnvironment, value: LoadInput): Promise<OutsideToolResult> {
  const vault = env.deps.docsVault;

  if (!vault) {
    return { text: "This run has no access to the vault's files, so it can't read a snapshot.", isError: true };
  }

  const folder = await resolveSnapshotFolder(vault, value.snapshot);

  if (!folder.ok) {
    return { text: folder.message, isError: true };
  }

  const snapshot = await readSnapshotFolder(vault, folder.folder);

  return snapshot.ok ? send(env, value, snapshot.folder, snapshot.entries) : { text: snapshot.message, isError: true };
}

async function send(env: SqlLocalEnvironment, value: LoadInput, folder: string, entries: TarEntry[]): Promise<OutsideToolResult> {
  const answer = await env.access.client.loadSql(env.context.vault, value.name, value.database, tarOf(entries));

  return answer.ok ? loadText(folder, value.name, answer.value) : failure(answer);
}
