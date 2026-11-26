import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import type { ScriptFolder } from "./models/ScriptFolder";

// Windows keeps a folder locked for a moment after the process that used it ends.
const REMOVE_RETRIES = 5;

export async function withScriptFolder<T>(root: string, use: (folder: ScriptFolder) => Promise<T>): Promise<T> {
  const base = await mkdtemp(join(root, "powerloom-action-"));

  try {
    const folder = { work: join(base, "work"), denoCache: join(base, "deno") };

    await mkdir(folder.work);

    return await use(folder);
  } finally {
    await removeFolder(base);
  }
}

// A folder left behind must not replace how the call ended.
async function removeFolder(path: string): Promise<void> {
  try {
    await rm(path, { recursive: true, force: true, maxRetries: REMOVE_RETRIES });
  } catch (error) {
    console.warn(`Couldn't remove the action's temporary folder ${path}.`, error);
  }
}
