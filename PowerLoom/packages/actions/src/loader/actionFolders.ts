import type { Stats } from "node:fs";
import { lstat, readdir } from "node:fs/promises";
import { join } from "node:path";
import { LINKED_ACTION_FOLDER, MANIFEST_FILE } from "./constants";
import type { ActionFolder } from "./models/ActionFolder";

const ACTIONS = "actions";

// The folders of `actions/` that hold a manifest, and every entry that can't be one, with the reason.
export async function actionFolders(vaultFolder: string): Promise<ActionFolder[]> {
  const root = join(vaultFolder, ACTIONS);

  try {
    return await foldersIn(root);
  } catch (error) {
    return [unreadable(ACTIONS, root, error)];
  }
}

async function foldersIn(root: string): Promise<ActionFolder[]> {
  const stats = await statsOf(root);

  if (stats === null) {
    return [];
  }

  if (!stats.isDirectory()) {
    return [{ name: ACTIONS, path: root, problem: `"${ACTIONS}" is a file or a link: it must be a folder of the vault.` }];
  }

  // Hidden entries are the system's or a tool's (".DS_Store"), not actions.
  const names = (await readdir(root)).filter((name) => !name.startsWith("."));
  const folders = await Promise.all(names.map((name) => entryOf(name, join(root, name))));

  return folders.filter((folder) => folder !== null).sort((first, second) => first.name.localeCompare(second.name));
}

// Null for a folder without a manifest, which isn't an action.
async function entryOf(name: string, path: string): Promise<ActionFolder | null> {
  try {
    return await declaredFolder(name, path);
  } catch (error) {
    return unreadable(name, path, error);
  }
}

async function declaredFolder(name: string, path: string): Promise<ActionFolder | null> {
  const stats = await lstat(path);

  if (stats.isSymbolicLink()) {
    return { name, path, problem: LINKED_ACTION_FOLDER };
  }

  if (!stats.isDirectory()) {
    return { name, path, problem: `"${ACTIONS}/${name}" isn't a folder: each action is a folder of its own.` };
  }

  return (await statsOf(join(path, MANIFEST_FILE))) === null ? null : { name, path, problem: null };
}

// Null when nothing is there.
async function statsOf(path: string): Promise<Stats | null> {
  try {
    return await lstat(path);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return null;
    }

    throw error;
  }
}

// The error's code only: its message holds the path on this machine.
function unreadable(name: string, path: string, error: unknown): ActionFolder {
  const reason = (error as NodeJS.ErrnoException).code ?? "unknown error";

  return { name, path, problem: `It can't be read (${reason}).` };
}
