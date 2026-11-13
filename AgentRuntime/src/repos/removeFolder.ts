import { rm } from "node:fs/promises";
import { unlockControlFiles, unlockRepoControlFiles } from "./controlFiles";

/** Removes a worktree folder: its control files get write access back first, as a read-only folder keeps its entries from
 *  being removed. A missing folder is not an error. */
export async function removeFolder(path: string): Promise<void> {
  await unlockControlFiles(path);
  await rm(path, { recursive: true, force: true });
}

/** Removes a cached clone, whose hooks and config are read-only as well. */
export async function removeCheckoutFolder(path: string): Promise<void> {
  await unlockRepoControlFiles(path);
  await removeFolder(path);
}
