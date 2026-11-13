import { constants } from "node:fs";
import { lstat, open } from "node:fs/promises";
import { basename } from "node:path";
import { WorktreeFsError } from "./WorktreeFsError";

// A file in a git admin folder (a worktree's `locked`, `gitdir`, `.git` pointer) is small text. The sandbox's git writes to the admin
// folder of its own worktree, so such a file can be a link to anything the runner may read, or huge: it is read only when it is a
// plain file of a modest size, opened without following a link, and it must be the very file that was looked at. What it holds is
// never put into an error: a refusal names the file, not its content.
const NO_FOLLOW = constants.O_NOFOLLOW ?? 0;
export const ADMIN_FILE_MAX_BYTES = 16 * 1024;

/** The file's text, or null when it does not exist. A link, a file that is not a plain one, or one over `maxBytes` throws WorktreeFsError. */
export async function readAdminText(path: string, maxBytes = ADMIN_FILE_MAX_BYTES): Promise<string | null> {
  const before = await lstatOrNull(path);

  if (before === null) {
    return null;
  }

  refuse(path, !before.isFile() || before.isSymbolicLink(), "is not a plain file");
  refuse(path, before.size > maxBytes, `is larger than ${maxBytes} bytes`);

  const file = await open(path, constants.O_RDONLY | NO_FOLLOW).catch(() => {
    throw refusal(path, "is a link or cannot be opened");
  });

  try {
    const after = await file.stat();

    refuse(path, !after.isFile() || after.ino !== before.ino || after.dev !== before.dev, "changed while it was opened");

    return (await file.readFile({ encoding: "utf8" })).slice(0, maxBytes);
  } finally {
    await file.close();
  }
}

function refuse(path: string, isRefused: boolean, why: string): void {
  if (isRefused) {
    throw refusal(path, why);
  }
}

function refusal(path: string, why: string): WorktreeFsError {
  return new WorktreeFsError(`${basename(path)} in a git folder ${why}: the runner does not read it.`);
}

async function lstatOrNull(path: string) {
  try {
    return await lstat(path);
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;

    if (code === "ENOENT" || code === "ENOTDIR") {
      return null;
    }

    throw error;
  }
}
