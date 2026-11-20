import { readFile } from "node:fs/promises";
import { scopedFilePath } from "./scopedFilePath";

// A note of one vault folder as text, null when it isn't there; a path that would leave the folder (or goes through a link) is refused.
export async function readVaultNote(root: string, relativePath: string): Promise<string | null> {
  const path = await pathInside(root, relativePath);

  try {
    return await readFile(path, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return null;
    }

    throw error;
  }
}

async function pathInside(root: string, relativePath: string): Promise<string> {
  try {
    return (await scopedFilePath(root, relativePath)).path;
  } catch (error) {
    throw new Error(`Refused to access outside the Vault folder: ${relativePath}`, { cause: error });
  }
}
