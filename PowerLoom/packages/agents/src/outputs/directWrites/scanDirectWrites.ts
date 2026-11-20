import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import type { DirectWriteCount } from "./models/DirectWriteCount";

const SKIPPED_FOLDERS = new Set(["node_modules", ".next", "dist", "build", ".turbo", ".claude"]);
const SOURCE = /\.(ts|tsx|js|jsx|mjs|mts|cjs|cts)$/;
const TABLE_EXPORT = /^export const (\w+) = pgTable\(/gm;
const DRIZZLE_FILE = /from "(?:drizzle-orm[^"]*|@powerloom\/db)"|\bPowerLoomDb\b/;
// Raw SQL that changes data or schema, handed to sql`...`, execute(...) or query(...).
const RAW_WRITE = /\b(?:sql|query|execute)\s*(?:<[^>]*>)?\s*\(?\s*[`"'](?:\s*--[^\n]*\n)*\s*(?:insert\s+into|update\s+[\w."]+\s+set|delete\s+from|truncate\b|alter\s+table|create\s+(?:unique\s+)?(?:table|index|schema)|drop\s+(?:table|index|schema|column))/gi;
const COLLECTION_VARIABLE = /(\w+)\s*(?::[^=;\n]*)?=\s*new (?:Map|Set|WeakMap|WeakSet)\b/g;

// Where runtime code lives, relative to the repository root: PowerLoom's packages, apps and scripts, and the sibling libraries it runs.
export const RUNTIME_FOLDERS = ["PowerLoom/packages", "PowerLoom/apps", "PowerLoom/scripts", "PowerLoom/tools", "AgentConfig", "AgentRuntime", "AgentUsage"];

// The drizzle tables PowerLoom's schema declares: a write is an `.insert`, `.update` or `.delete` call on one of them.
export function schemaTables(root: string): string[] {
  const schema = readFileSync(join(root, "PowerLoom/packages/db/src/schema.ts"), "utf8");

  return [...schema.matchAll(TABLE_EXPORT)].map((match) => match[1]);
}

// The direct writes of every runtime source file (tests, declarations and the schema's own package excluded), per file: drizzle
// `insert`/`update`/`delete` on a schema table (plain or qualified, whatever the receiver is called, in a file that uses drizzle or
// PowerLoom's db type), and raw SQL writes or DDL given to `sql`, `execute` or `query`.
export function scanDirectWrites(root: string): DirectWriteCount[] {
  const tables = schemaTables(root);
  const drizzleWrite = new RegExp(String.raw`([\w$.]*)\s*\.(insert|update|delete)\(\s*(?:\w+\.)?(?:${tables.join("|")})\s*\)`, "g");
  const counts: DirectWriteCount[] = [];

  for (const file of RUNTIME_FOLDERS.flatMap((folder) => (existsSync(join(root, folder)) ? sourceFiles(join(root, folder)) : []))) {
    const found = writesIn(withoutComments(readFileSync(file, "utf8")), drizzleWrite);

    if (found > 0) {
      counts.push({ file: relative(root, file).replaceAll("\\", "/"), writes: found });
    }
  }

  return counts.sort((a, b) => a.file.localeCompare(b.file));
}

function writesIn(source: string, drizzleWrite: RegExp): number {
  const drizzle = DRIZZLE_FILE.test(source) ? [...source.matchAll(drizzleWrite)].filter((match) => !isCollection(match[1], source)).length : 0;

  return drizzle + [...source.matchAll(RAW_WRITE)].length;
}

// `running.delete(repo)` on a Map is not a write, whatever a table is called.
function isCollection(receiver: string, source: string): boolean {
  const name = receiver.split(".").at(-1) ?? "";
  const collections = new Set([...source.matchAll(COLLECTION_VARIABLE)].map((match) => match[1]));

  return name !== "" && collections.has(name);
}

export function withoutComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`])\/\/[^\n]*/g, "$1");
}

export function sourceFiles(folder: string): string[] {
  return readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
    if (entry.isDirectory()) {
      return SKIPPED_FOLDERS.has(entry.name) ? [] : sourceFiles(join(folder, entry.name));
    }

    return isWriterSource(join(folder, entry.name)) ? [join(folder, entry.name)] : [];
  });
}

function isWriterSource(path: string): boolean {
  const normal = path.replaceAll("\\", "/");

  return SOURCE.test(path) && !/\.(test|spec)\./.test(normal) && !normal.endsWith(".d.ts") && !normal.includes("PowerLoom/packages/db/");
}
