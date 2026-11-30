import { vaultsExclude } from "@powerloom/vault";
import { readdir } from "node:fs/promises";

// The folders of the vaults root that aren't vaults yet: what the vaults dialog offers to add. An unreadable root
// (not mounted) offers none; the folder can still be typed. The excluded folders (VAULTS_EXCLUDE: PowerLoom's own
// backlog vault, which the backend refuses to add too) are never offered.
export async function freeVaultFolders(vaults: string[], excluded: string[] = vaultsExclude()): Promise<string[]> {
  try {
    const entries = await readdir(process.env.VAULTS_DIR ?? "/vaults", { withFileTypes: true });
    const hidden = new Set([...vaults, ...excluded]);

    return entries.filter((entry) => entry.isDirectory() && !entry.name.startsWith(".") && !hidden.has(entry.name)).map((entry) => entry.name).sort();
  } catch {
    return [];
  }
}
