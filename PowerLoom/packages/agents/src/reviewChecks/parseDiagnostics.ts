import type { CheckFinding } from "./models/CheckFinding";

// No tool or language is named here: two line shapes cover the compilers and analyzers that print one finding per line.
// `path(line,col): warning ID: message` (MSBuild, tsc) and `path:line:col: warning ID message` (gcc, clang, eslint's unix format, most linters).
const PARENTHESISED = /^(?<path>.+?)\((?<line>\d+)(?:,\d+)*\)\s*:\s*(?<severity>warning|error)(?:\s+(?<id>[^\s:]+))?\s*:\s*(?<message>.*)$/i;
const COLON_SEPARATED = /^(?<path>(?:[A-Za-z]:)?[^:\n]+?):(?<line>\d+)(?::\d+)?:\s*(?<severity>warning|error)\b:?\s*(?<rest>.*)$/i;
const LEADING_CODE = /^(?<id>[A-Z][A-Za-z]*\d+[\w-]*)\s*:?\s*(?<message>.*)$/;
const TRAILING_CODE = /^(?<message>.*?)\s*\[(?<id>-?[\w-]+)\]$/;
// MSBuild ends a finding with the project that printed it: `… [/workspace/app/App.csproj]`.
const TRAILING_PROJECT = /\s*\[[^\]]*\.\w*proj\]$/i;

/** What a parsed line needs to say where a finding is: the sandbox folders the tool ran in (their prefix is cut from absolute paths) and the folder a `cd` put it in (relative paths are relative to that). */
export interface PathContext {
  workspaceFolders: string[];
  cdFolder: string | null;
}

/** The findings in lines a check printed; lines of any other shape are ignored. */
export function parseDiagnostics(lines: string[], context: PathContext): CheckFinding[] {
  return lines.map((line) => parseDiagnostic(line.trim(), context)).filter((finding): finding is CheckFinding => finding !== null);
}

function parseDiagnostic(line: string, context: PathContext): CheckFinding | null {
  const parenthesised = PARENTHESISED.exec(line);

  if (parenthesised?.groups) {
    const { path, line: lineNumber, severity, id, message } = parenthesised.groups;

    return finding(path, lineNumber, severity, id ?? "", message, context);
  }

  const colonSeparated = COLON_SEPARATED.exec(line);

  if (!colonSeparated?.groups) {
    return null;
  }

  const { path, line: lineNumber, severity, rest } = colonSeparated.groups;
  const { id, message } = codeAndMessage(rest);

  return finding(path, lineNumber, severity, id, message, context);
}

function codeAndMessage(rest: string): { id: string; message: string } {
  const leading = LEADING_CODE.exec(rest);

  if (leading?.groups) {
    return { id: leading.groups.id, message: leading.groups.message };
  }

  const trailing = TRAILING_CODE.exec(rest);

  return trailing?.groups ? { id: trailing.groups.id, message: trailing.groups.message } : { id: "", message: rest };
}

function finding(path: string, line: string, severity: string, id: string, message: string, context: PathContext): CheckFinding {
  return {
    path: repoRelative(path.trim(), context),
    line: Number(line),
    severity: severity.toLowerCase() === "error" ? "error" : "warning",
    id,
    message: cleanMessage(message, context),
  };
}

// The same warning must read the same in the base and head runs, which sit in different folders: no sandbox folder in a path or a message, no project suffix.
function cleanMessage(message: string, context: PathContext): string {
  return context.workspaceFolders.reduce((text, folder) => text.split(`/workspace/${folder}/`).join(""), message.replace(TRAILING_PROJECT, "")).trim();
}

function repoRelative(path: string, context: PathContext): string {
  const slashed = path.replace(/\\/g, "/");
  const inWorkspace = context.workspaceFolders.map((folder) => `/workspace/${folder}/`).find((prefix) => slashed.startsWith(prefix));
  const relative = (inWorkspace ? slashed.slice(inWorkspace.length) : slashed).replace(/^\.\//, "");

  return inWorkspace || relative.startsWith("/") || !context.cdFolder ? relative : `${context.cdFolder}/${relative}`;
}
