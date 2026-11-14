import { createHash } from "node:crypto";
import type { IncomingMessage } from "node:http";
import { COPIED_FILES_DIR, MAX_COPIED_FILE_BYTES, MAX_COPIED_TOTAL_BYTES, copiedNameRefusal, type CopiedFile } from "@powerloom/sandbox";
import type { ContainerExec } from "../docker/ContainerExec";
import type { Outcome } from "../models/Outcome";

const COPY_DEADLINE_MS = 120_000;
const TOO_MUCH = 6;
const SHORT = 5;

// $1 the file's path, $2 its length in bytes, $3 the most the folder may hold with this file in it. The bytes come on stdin and are read by length (`head -c`: Docker
// Desktop's exec pipe on Windows does not pass the half-close that would end `cat`). The file is made with no rights but its owner's (umask 077, so no execute
// bit), an older file of that name (a link included) is removed first, and the size on disk must be what was sent. What is on disk is hashed by a second exec
// (HASH_SCRIPT): on Docker Desktop the stdout of an exec that took stdin can come back empty.
const COPY_SCRIPT = [
  "set -e",
  "umask 077",
  `dir="$(dirname -- "$1")"`,
  `mkdir -p -- "$dir"`,
  `rm -f -- "$1"`,
  `used=$(du -sb -- "$dir" | cut -f1)`,
  `[ $((used + $2)) -le "$3" ] || { echo "the copied files would weigh more than $3 bytes together" >&2; exit ${TOO_MUCH}; }`,
  `head -c "$2" > "$1"`,
  `[ "$(stat -c %s -- "$1")" = "$2" ] || { echo "fewer bytes arrived than the $2 sent" >&2; exit ${SHORT}; }`,
].join("\n");

const HASH_SCRIPT = `sha256sum -- "$1" | cut -d' ' -f1`;

/** Copies a file into the sandbox as bytes, through the exec's stdin: the one way a file the runner holds gets into the sandbox besides a repo's tar. It never touches
 *  the run's worktree or a repo: the file lands in the sandbox's own copied-files folder. The size is capped here, whatever the caller says. */
export class CopiedFiles {
  constructor(private readonly exec: ContainerExec) {}

  async copy(name: string, request: IncomingMessage): Promise<Outcome<CopiedFile>> {
    const refusal = copiedNameRefusal(name);

    if (refusal) {
      return { ok: false, reason: refusal };
    }

    const declared = Number(request.headers["content-length"]);

    if (Number.isFinite(declared) && declared > MAX_COPIED_FILE_BYTES) {
      return { ok: false, reason: tooBig(declared) };
    }

    const bytes = await readCapped(request);

    return bytes === null ? { ok: false, reason: tooBig() } : this.write(name, bytes);
  }

  private async write(name: string, bytes: Buffer): Promise<Outcome<CopiedFile>> {
    const path = `${COPIED_FILES_DIR}/${name}`;
    const result = await this.exec.run(["sh", "-c", COPY_SCRIPT, "sh", path, String(bytes.length), String(MAX_COPIED_TOTAL_BYTES)], { stdin: bytes, deadlineMs: COPY_DEADLINE_MS });

    if (result.exitCode === TOO_MUCH) {
      return { ok: false, reason: tooMuch() };
    }

    if (result.exitCode !== 0) {
      await this.discard(path);

      throw new Error(`Copying ${name} into the sandbox failed: ${result.stderr.trim() || `exit code ${result.exitCode}`}`);
    }

    return this.checked(path, bytes);
  }

  // What the sandbox reads back must be what was sent: a byte lost or changed on the way is a failure and the file is removed, never left to pass for the attachment.
  private async checked(path: string, bytes: Buffer): Promise<Outcome<CopiedFile>> {
    const sent = createHash("sha256").update(bytes).digest("hex");
    const hashed = await this.exec.run(["sh", "-c", HASH_SCRIPT, "sh", path], { deadlineMs: COPY_DEADLINE_MS });
    const written = hashed.stdout.toString("utf8").trim();

    if (hashed.exitCode !== 0 || written !== sent) {
      await this.discard(path);

      throw new Error(`The copy of ${path} is not what was sent (sha256 ${written || "unreadable"} against ${sent}).`);
    }

    return { ok: true, value: { path, bytes: bytes.length, sha256: sent } };
  }

  private async discard(path: string): Promise<void> {
    await this.exec.run(["rm", "-f", "--", path], { deadlineMs: COPY_DEADLINE_MS });
  }
}

// The body, up to the cap; null when it is longer (the rest is not read).
async function readCapped(request: IncomingMessage): Promise<Buffer | null> {
  const chunks: Buffer[] = [];
  let size = 0;

  for await (const chunk of request) {
    size += (chunk as Buffer).length;

    if (size > MAX_COPIED_FILE_BYTES) {
      return null;
    }

    chunks.push(chunk as Buffer);
  }

  return Buffer.concat(chunks);
}

// Said by the service, from the exit code: the stderr of an exec that took stdin can come back empty on Docker Desktop.
function tooMuch(): string {
  return `The copied files would weigh more than ${MAX_COPIED_TOTAL_BYTES / 1024 / 1024} MB together: remove a copied file you no longer need with rm, then copy this one.`;
}

function tooBig(size?: number): string {
  return `The file ${size === undefined ? "is" : `is ${size} bytes, and`} over the ${MAX_COPIED_FILE_BYTES / 1024 / 1024} MB that may be copied into a sandbox.`;
}
