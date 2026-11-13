import type { ContainerExec } from "../docker/ContainerExec";
import type { FileStore } from "../models/FileStore";

// Files the patch and edit tools read and write, as the sandbox user inside the container: they can't reach anything a
// command couldn't.
const MAX_FILE_BYTES = 5 * 1024 * 1024;
const FILE_DEADLINE_MS = 60_000;
const MISSING = 3;
const TOO_LARGE = 4;

const READ_SCRIPT = `[ -f "$1" ] || exit ${MISSING}; [ "$(stat -c %s -- "$1")" -le ${MAX_FILE_BYTES} ] || exit ${TOO_LARGE}; cat -- "$1"`;
// $2 is the content's length in bytes: the write reads that many and ends, so it never waits for the end of its input (Docker Desktop's exec pipe on Windows
// does not pass the half-close that ends `cat`).
// `head -c` ends with 0 when the input is shorter, so the file's size is checked: a write that got fewer bytes than were sent fails, and does not pass for a whole file.
const WRITE_SCRIPT = `mkdir -p -- "$(dirname -- "$1")" && head -c "$2" > "$1" && { [ "$(stat -c %s -- "$1")" = "$2" ] || { echo "fewer bytes arrived than the $2 sent" >&2; exit 5; }; }`;
const REMOVE_SCRIPT = `rm -f -- "$1"`;

export class ContainerFileStore implements FileStore {
  constructor(private readonly exec: ContainerExec) {}

  async read(path: string): Promise<string | null> {
    const result = await this.exec.run(["sh", "-c", READ_SCRIPT, "sh", path], { deadlineMs: FILE_DEADLINE_MS });

    if (result.exitCode === MISSING) {
      return null;
    }

    if (result.exitCode === TOO_LARGE) {
      throw new Error(`${path} is larger than ${MAX_FILE_BYTES / 1024 / 1024} MB: change it with a command`);
    }

    return succeeded(result.exitCode, result.stderr, `read ${path}`) ? result.stdout.toString("utf8") : null;
  }

  async write(path: string, content: string): Promise<void> {
    const bytes = Buffer.from(content, "utf8");
    const result = await this.exec.run(["sh", "-c", WRITE_SCRIPT, "sh", path, String(bytes.length)], { stdin: bytes, deadlineMs: FILE_DEADLINE_MS });

    succeeded(result.exitCode, result.stderr, `write ${path}`);
  }

  async remove(path: string): Promise<void> {
    const result = await this.exec.run(["sh", "-c", REMOVE_SCRIPT, "sh", path], { deadlineMs: FILE_DEADLINE_MS });

    succeeded(result.exitCode, result.stderr, `remove ${path}`);
  }
}

function succeeded(exitCode: number, stderr: string, what: string): true {
  if (exitCode !== 0) {
    throw new Error(`Could not ${what}: ${stderr.trim() || `exit code ${exitCode}`}`);
  }

  return true;
}
