import type { PowerLoomDb } from "@powerloom/db";
import type { SkillFolderSetting } from "../models/SkillFolderSetting";
import { readValue, saveValue } from "../settings";

export const SKILL_FOLDERS_KEY = "skills:folders";

// Before the setting is saved, the whole mounted root is the one user folder, as it was before the setting existed.
export const DEFAULT_SKILL_FOLDER_SETTING: SkillFolderSetting = { folders: [{ path: ".", enabled: true }], uploadFolder: "." };

// A folder under the root, never outside it: plain names joined by "/", no "." or ".." parts.
const RELATIVE_FOLDER = /^[A-Za-z0-9_][A-Za-z0-9_. -]*(\/[A-Za-z0-9_][A-Za-z0-9_. -]*)*$/;

export async function readSkillFolderSetting(db: PowerLoomDb): Promise<SkillFolderSetting> {
  return (await readValue<SkillFolderSetting>(db, SKILL_FOLDERS_KEY)) ?? DEFAULT_SKILL_FOLDER_SETTING;
}

export async function saveSkillFolderSetting(db: PowerLoomDb, setting: SkillFolderSetting): Promise<void> {
  await saveValue(db, SKILL_FOLDERS_KEY, setting);
}

// The search order: the base folders (the hosts' SKILL_FOLDERS), with the user's root replaced by its enabled folders.
export function resolveSkillFolders(base: string[], userRoot: string | null, setting: SkillFolderSetting): string[] {
  if (!userRoot) {
    return base;
  }

  const user = setting.folders.filter((folder) => folder.enabled).map((folder) => userFolderPath(userRoot, folder.path));

  return base.flatMap((folder) => (folder === userRoot ? user : [folder]));
}

export async function skillFoldersOf(db: PowerLoomDb, base: string[], userRoot: string | null): Promise<string[]> {
  return resolveSkillFolders(base, userRoot, await readSkillFolderSetting(db));
}

export function userFolderPath(userRoot: string, relative: string): string {
  return relative === "." ? userRoot : `${userRoot}/${relative}`;
}

// PowerLoom writes its own folder and the user's root (user decision 2026-11-27); other folders (DevHub) are view-only.
export function isWritableSkillFolder(folder: string, powerloomFolder: string | null, userRoot: string | null): boolean {
  const isUserFolder = userRoot !== null && (folder === userRoot || folder.startsWith(`${userRoot}/`));

  return folder === powerloomFolder || isUserFolder;
}

// Why a setting can't be saved, or null.
export function skillFolderSettingProblem(setting: SkillFolderSetting): string | null {
  const paths = setting.folders.map((folder) => folder.path);
  const invalid = paths.find((path) => !isRelativeFolder(path));

  if (invalid !== undefined) {
    return `"${invalid}" isn't a folder inside the skills root.`;
  }

  if (new Set(paths).size !== paths.length) {
    return "A folder is listed twice.";
  }

  const isUploadEnabled = setting.folders.some((folder) => folder.enabled && folder.path === setting.uploadFolder);

  return isUploadEnabled ? null : "Uploads go to one of the folders that are switched on.";
}

function isRelativeFolder(path: string): boolean {
  return path === "." || RELATIVE_FOLDER.test(path);
}
