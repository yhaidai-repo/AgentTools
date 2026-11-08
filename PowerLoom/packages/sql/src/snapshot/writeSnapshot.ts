import { mkdir, readdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import type { SnapshotFile } from "./models/SnapshotFile";

// Writes a snapshot into an empty (or new) folder; it never overwrites an earlier snapshot.
export async function writeSnapshot(folder: string, files: SnapshotFile[]): Promise<void> {
  await mkdir(folder, { recursive: true });

  if ((await readdir(folder)).length > 0) {
    throw new Error(`${folder} is not empty: a snapshot goes into a new folder.`);
  }

  for (const file of files) {
    await mkdir(dirname(join(folder, file.path)), { recursive: true });
    await writeFile(join(folder, file.path), file.content, "utf8");
  }
}
