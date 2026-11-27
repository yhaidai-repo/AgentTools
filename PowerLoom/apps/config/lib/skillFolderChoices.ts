import { readdir, stat } from "node:fs/promises";
import { skillFolderSettingProblem, userFolderPath } from "@powerloom/core";

const MAX_DEPTH = 3;

// What Settings → Agents → Skill folders offers: the skills root itself, and every folder under it that holds skills.
export async function skillFolderChoices(root: string): Promise<string[]> {
  const below = await choicesBelow(root, ".", 1);

  return [".", ...below.sort()];
}

// The first of the folders that isn't there under the skills root, or null.
export async function missingSkillFolder(root: string, folders: string[]): Promise<string | null> {
  const present = await Promise.all(folders.map((folder) => isDirectory(userFolderPath(root, folder))));

  return folders.find((_folder, index) => !present[index]) ?? null;
}

async function choicesBelow(root: string, parent: string, depth: number): Promise<string[]> {
  const names = await subfolderNames(userFolderPath(root, parent));
  const found = await Promise.all(names.map((name) => choicesAt(root, parent === "." ? name : `${parent}/${name}`, depth)));

  return found.flat();
}

// A skill's own subfolders are its supporting files, so the search stops at a skill.
async function choicesAt(root: string, folder: string, depth: number): Promise<string[]> {
  const path = userFolderPath(root, folder);

  if (!isSavableFolder(folder) || (await isSkill(path))) {
    return [];
  }

  const own = (await holdsSkills(path)) ? [folder] : [];
  const below = depth < MAX_DEPTH ? await choicesBelow(root, folder, depth + 1) : [];

  return [...own, ...below];
}

// Only what the setting accepts is offered, which leaves out .trash and every other hidden folder.
function isSavableFolder(folder: string): boolean {
  return skillFolderSettingProblem({ folders: [{ path: folder, enabled: true }], uploadFolder: folder }) === null;
}

async function holdsSkills(path: string): Promise<boolean> {
  const names = await subfolderNames(path);
  const skills = await Promise.all(names.map((name) => isSkill(`${path}/${name}`)));

  return skills.includes(true);
}

function isSkill(path: string): Promise<boolean> {
  return stat(`${path}/SKILL.md`).then((entry) => entry.isFile(), () => false);
}

function isDirectory(path: string): Promise<boolean> {
  return stat(path).then((entry) => entry.isDirectory(), () => false);
}

// A folder that can't be read (e.g. the root isn't mounted) has no subfolders to offer.
async function subfolderNames(path: string): Promise<string[]> {
  try {
    const entries = await readdir(path, { withFileTypes: true });

    return entries.filter((entry) => entry.isDirectory()).map((entry) => entry.name);
  } catch {
    return [];
  }
}
