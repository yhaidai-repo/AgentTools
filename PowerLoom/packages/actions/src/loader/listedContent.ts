import { constants } from "node:fs";
import { open, type FileHandle } from "node:fs/promises";
import { join } from "node:path";
import type { ListedFile } from "./models/ListedFile";

// Where the system has them: a link put in the file's place isn't followed, and a pipe put there isn't waited on.
const READ_FLAGS = constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0);

// The listed file's content; throws when it is no longer the plain file of the size the listing found.
export async function listedContent(folder: string, { path, size }: ListedFile): Promise<Buffer> {
  const handle = await open(join(folder, path), READ_FLAGS);

  try {
    const stats = await handle.stat();
    const content = stats.isFile() && stats.size === size ? await readUpTo(handle, size + 1) : null;

    if (content?.length !== size) {
      throw new Error(`"${path}" changed while it was read: load the actions again.`);
    }

    return content;
  } finally {
    await handle.close();
  }
}

// One byte more than expected is asked for, which shows a file that grew without reading all of it.
async function readUpTo(handle: FileHandle, limit: number): Promise<Buffer> {
  const buffer = Buffer.alloc(limit);
  let filled = 0;
  let read = 0;

  do {
    ({ bytesRead: read } = await handle.read(buffer, filled, limit - filled, filled));
    filled += read;
  } while (read > 0 && filled < limit);

  return buffer.subarray(0, filled);
}
