import { WORKSPACE } from "./sandboxConstants";

/** Where files copied into a sandbox as bytes (an attachment to inspect) are put: one folder of the sandbox's own workspace, never a repo or the run's worktree, so
 *  nothing of it can reach git. */
export const COPIED_FILES_DIR = `${WORKSPACE}/files`;

/** Where an archive is extracted to be looked at: next to the copied files, on a filesystem of its own with a fixed size. */
export const EXTRACTED_DIR = `${WORKSPACE}/extracted`;

/** The most one copied file may weigh, and the most all of them may weigh together: the sandbox's disk is the agent's to fill, but not with one call. */
export const MAX_COPIED_FILE_BYTES = 20 * 1024 * 1024;
export const MAX_COPIED_TOTAL_BYTES = 100 * 1024 * 1024;

const MAX_NAME_CHARS = 120;
// A plain file name: letters, digits, dot, underscore, dash and space, starting with a letter or digit, so no path, no hidden file and no option-looking name.
const SAFE_NAME = /^[A-Za-z0-9][A-Za-z0-9._ -]*$/;

/** Why a name may not be used for a copied file, or null when it may: one name, no folder, no `..`, no absolute path. */
export function copiedNameRefusal(name: string): string | null {
  if (name.length === 0 || name.length > MAX_NAME_CHARS) {
    return `The file name must be 1 to ${MAX_NAME_CHARS} characters.`;
  }

  if (/[\\/]/.test(name) || name.includes("..")) {
    return "The file name is one name: no folder, no `..`, no absolute path.";
  }

  return SAFE_NAME.test(name) ? null : "The file name may hold only letters, digits, dot, underscore, dash and space, and starts with a letter or digit.";
}

/** A name for an attachment's own file name that passes `copiedNameRefusal`: its last path part, anything else turned into `_`, and `prefix` in front, cut to the length that is allowed with its extension kept. */
export function copiedNameFor(fileName: string, prefix: string): string {
  const last = fileName.split(/[\\/]/).pop() ?? "";
  const cleaned = last.replace(/[^A-Za-z0-9._ -]/g, "_").replace(/\.{2,}/g, "_").replace(/^[. _-]+/, "");
  const room = MAX_NAME_CHARS - prefix.length - 1;
  const extension = /\.[A-Za-z0-9]{1,10}$/.exec(cleaned)?.[0] ?? "";
  const stem = cleaned.slice(0, cleaned.length - extension.length).slice(0, Math.max(1, room - extension.length));

  return `${prefix}-${stem || "file"}${extension}`;
}
