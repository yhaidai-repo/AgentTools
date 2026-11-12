import { chmodSync, closeSync, constants, fchownSync, lstatSync, mkdirSync, openSync, readdirSync, rmSync, unlinkSync, writeSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { SANDBOX_GID, SANDBOX_UID, canChangeOwners } from "../../repos/sandboxOwnership";

const PREFIX = "agenttools-shell-routes";
const ONE_HOUR_MS = 60 * 60 * 1000;
// Sticky, the runner's: others may add files and use their own, not list or remove another's.
const STICKY_DROP_BOX = 0o1733;
let prepared: string | null = null;

/** The runner's folder for the results it replays to the CLI's shell: one per runner process, and the runner's own (a folder the CLI's user owned could
 *  have its entries swapped for links under the runner's feet). Where the CLI runs as the sandbox user it is mode 1733 like /tmp: that user can add a file
 *  and open or remove its own, nobody can list it, and the runner makes each file with O_EXCL | O_NOFOLLOW (writeReplayFile). Folders of runner
 *  processes that are gone are removed when this one is made. */
export function replayFolder(): string {
  if (prepared === null) {
    prepared = makeFolder();
    removeFoldersOfDeadProcesses();
  }

  return prepared;
}

/** Writes a replay file as a new file only (an existing name, a link included, is removed, never written through), given to the user the CLI runs as by
 *  the open file, and removes the files an aborted call left behind. */
export function writeReplayFile(file: string, content: string): void {
  const descriptor = openNewFile(file);

  try {
    writeSync(descriptor, content);

    if (canChangeOwners()) {
      fchownSync(descriptor, SANDBOX_UID, SANDBOX_GID);
    }
  } finally {
    closeSync(descriptor);
  }

  removeOldFiles(replayFolder());
}

function openNewFile(file: string): number {
  const flags = constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | (constants.O_NOFOLLOW ?? 0);

  try {
    return openSync(file, flags, 0o600);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "EEXIST") {
      throw error;
    }

    unlinkSync(file);

    return openSync(file, flags, 0o600);
  }
}

function makeFolder(): string {
  const folder = join(tmpdir(), `${PREFIX}-${process.pid}`);

  rmSync(folder, { recursive: true, force: true });
  mkdirSync(folder, { mode: 0o700 });

  if (canChangeOwners()) {
    chmodSync(folder, STICKY_DROP_BOX);
  }

  return folder;
}

function removeOldFiles(folder: string): void {
  const old = readdirSync(folder).filter((name) => Date.now() - lstatSync(join(folder, name)).mtimeMs > ONE_HOUR_MS);

  old.forEach((name) => rmSync(join(folder, name), { force: true }));
}

function removeFoldersOfDeadProcesses(): void {
  const others = readdirSync(tmpdir()).filter((name) => name.startsWith(`${PREFIX}-`) && name !== `${PREFIX}-${process.pid}`);

  others.filter((name) => !isRunning(Number(name.slice(PREFIX.length + 1)))).forEach((name) => rmSync(join(tmpdir(), name), { recursive: true, force: true }));
}

function isRunning(pid: number): boolean {
  try {
    process.kill(pid, 0);

    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === "EPERM";
  }
}
