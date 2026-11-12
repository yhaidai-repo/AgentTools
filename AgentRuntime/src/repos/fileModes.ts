import { chmod, lstat, readdir } from "node:fs/promises";
import type { Stats } from "node:fs";
import { join } from "node:path";

const WRITE_BITS = 0o222;
const OWNER_WRITE = 0o200;

/** Takes the write bits off `path` and everything under it (`writable` false: a file can't be changed, a folder gets no new
 *  entry and none removed), or gives the owner write access back. The file mode is the only lock: it does not stop the
 *  root user. A missing path and a symbolic link (which would lead outside) are left alone. */
export async function setWritable(path: string, writable: boolean): Promise<void> {
  const info = await lstatOrNull(path);

  if (!info || info.isSymbolicLink()) {
    return;
  }

  await chmod(path, writable ? info.mode | OWNER_WRITE : info.mode & ~WRITE_BITS);

  if (info.isDirectory()) {
    await setChildrenWritable(path, writable);
  }
}

export async function isFile(path: string): Promise<boolean> {
  return (await lstatOrNull(path))?.isFile() ?? false;
}

async function setChildrenWritable(folder: string, writable: boolean): Promise<void> {
  for (const child of await readdir(folder)) {
    await setWritable(join(folder, child), writable);
  }
}

async function lstatOrNull(path: string): Promise<Stats | null> {
  try {
    return await lstat(path);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return null;
    }

    throw error;
  }
}
