import { CODE_FILE } from "./constants";
import type { ActionFile } from "./models/ActionFile";

const CODE_FILE_IN_ANY_CASE = new RegExp(CODE_FILE.source, "i");
// "HELPER~1.TS": the name Windows may give a file besides its own.
const SHORT_NAME = /^[^.~]{1,6}~\d+(\.[^.]{0,3})?$/;

// Deno on a file system that ignores case, or knows a file by a short name too, would load such a file by another name.
export function fileNameProblem(files: ActionFile[]): string | null {
  const problems = files.filter((file) => CODE_FILE_IN_ANY_CASE.test(file.path)).map((file) => codeNameProblem(file.path));

  return problems.find((problem) => problem !== null) ?? null;
}

function codeNameProblem(path: string): string | null {
  if (!CODE_FILE.test(path)) {
    return `"${path}": a code file's extension is written in lower case.`;
  }

  if (path.split("/").some((part) => SHORT_NAME.test(part))) {
    return `"${path}" looks like a short (8.3) file name: give the file another name.`;
  }

  return null;
}
