import { filesPlaceholderProblem } from "@powerloom/core";
import type { PreparedCheck } from "./models/PreparedCheck";
import type { SkippedCheck } from "./models/SkippedCheck";

const FILES_PLACEHOLDER = "{files}";
const FOLDER_CHANGE = /^cd\s+(\S+)\s*&&\s*(.+)$/is;
const UNSAFE_NAME = /[\x00-\x1F\x7F]/;

/**
 * The line to run for a check. `{files}` becomes the changed files, each one shell-quoted as an argument of its own: a PR's file names can hold spaces, `;`, `$(…)` and
 * backticks, and are never pasted into the line as they are. Only the files below the folder a `cd` names are passed, named from that folder. A command without `{files}` runs on the whole repo.
 * A command whose `{files}` is quoted or inside a `sh -c` script is not run, whatever was saved: there the quoting would not hold.
 */
export function prepareCheck(command: string, files: string[], maxFiles: number): PreparedCheck | SkippedCheck {
  const cdFolder = folderOf(command);

  if (!command.includes(FILES_PLACEHOLDER)) {
    return { line: command, cdFolder };
  }

  const misused = filesPlaceholderProblem(command);

  if (misused !== null) {
    return { skipped: `its command is not run: ${misused}`, noFiles: false };
  }

  const covered = files.filter((file) => !UNSAFE_NAME.test(file)).flatMap((file) => nameFrom(cdFolder, file)).slice(0, maxFiles);

  if (covered.length === 0) {
    return { skipped: "no changed file for it to check", noFiles: true };
  }

  return { line: command.replace(FILES_PLACEHOLDER, () => covered.map(shellQuoted).join(" ")), cdFolder };
}

export function isPrepared(check: PreparedCheck | SkippedCheck): check is PreparedCheck {
  return "line" in check;
}

function folderOf(command: string): string | null {
  const folder = FOLDER_CHANGE.exec(command.trim())?.[1]?.replace(/\\/g, "/").replace(/^\.\//, "").replace(/\/+$/, "");

  return folder && folder !== "." ? folder : null;
}

function nameFrom(cdFolder: string | null, file: string): string[] {
  if (cdFolder === null) {
    return [file];
  }

  return file.startsWith(`${cdFolder}/`) ? [file.slice(cdFolder.length + 1)] : [];
}

/** One argument for a POSIX shell: in single quotes, a quote inside it written as '\'' ; a name that starts with `-` keeps a `./` so the tool does not read it as an option. */
export function shellQuoted(argument: string): string {
  const named = argument.startsWith("-") ? `./${argument}` : argument;

  return `'${named.replace(/'/g, `'\\''`)}'`;
}
