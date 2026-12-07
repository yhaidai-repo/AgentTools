import { readdir } from "node:fs/promises";
import { basename, dirname, join, relative, resolve } from "node:path";
import { isHiddenPath } from "../review/protectedNotes";
import { scanVault } from "../review/scanVault";
import { LintVaultIndex } from "./LintVaultIndex";
import { isInDependencyFolder } from "./notePlaces";

export async function readVaultIndex(vaultRoot: string): Promise<LintVaultIndex> {
  const root = resolve(vaultRoot);
  const vault = await scanVault(dirname(root), basename(root));
  const notes = vault.notes.filter((note) => !isInDependencyFolder(note.path));

  // VaultIndex keeps its other files to itself, so they are listed here with the folders.
  const entries = await readdir(root, { withFileTypes: true, recursive: true });
  const listed = entries.map((entry) => ({ entry, path: relative(root, join(entry.parentPath, entry.name)).replaceAll("\\", "/") }));
  const visible = listed.filter(({ path }) => !isHiddenPath(path) && !isInDependencyFolder(path));
  const folders = visible.filter(({ entry }) => entry.isDirectory()).map(({ path }) => path);
  const otherFiles = visible.filter(({ entry, path }) => entry.isFile() && !path.endsWith(".md")).map(({ path }) => path);

  return new LintVaultIndex(notes, otherFiles, folders);
}
