import { posix } from "node:path";
import type { Writable } from "node:stream";
import { WORKSPACE } from "@powerloom/sandbox";
import type { Outcome } from "../models/Outcome";
import type { ContainerExec } from "./ContainerExec";

const EXPORT_FOLDER = `${WORKSPACE}/.out`;
const LOOK_DEADLINE_MS = 30_000;
const STREAM_DEADLINE_MS = 10 * 60_000;

// A file the runner takes out of the sandbox (the bundle of a run's commits): only from the folder the service keeps command output
// in, of a size the caller allows, and streamed (never held whole here).
export class FileExport {
  constructor(private readonly exec: ContainerExec) {}

  /** The file's size in bytes, or why it cannot be exported. */
  async sizeOf(path: string, maxBytes: number): Promise<Outcome<number>> {
    const place = exportable(path);

    if (!place.ok) {
      return place;
    }

    const result = await this.exec.run(["stat", "-c", "%s", "--", place.value], { deadlineMs: LOOK_DEADLINE_MS });
    const size = Number.parseInt(result.stdout.toString("utf8"), 10);

    if (result.exitCode !== 0 || !Number.isFinite(size)) {
      return { ok: false, reason: `${path} doesn't exist in the sandbox` };
    }

    return size > maxBytes ? { ok: false, reason: `${path} is ${size} bytes, over the ${maxBytes} the caller allows` } : { ok: true, value: size };
  }

  /** Streams the first `size` bytes of the file into `sink` (which the caller ends). */
  async stream(path: string, size: number, sink: Writable): Promise<void> {
    await this.exec.streamTo(["head", "-c", String(size), "--", posix.normalize(path)], sink, STREAM_DEADLINE_MS);
  }
}

function exportable(path: string): Outcome<string> {
  const normal = posix.normalize(path);

  return !path.includes("\0") && normal.startsWith(`${EXPORT_FOLDER}/`) ? { ok: true, value: normal } : { ok: false, reason: `${path} is not a file under ${EXPORT_FOLDER}` };
}
