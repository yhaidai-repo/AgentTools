import type { PowerLoomDb } from "@powerloom/db";
import { skillFoldersOf } from "./skillFolderSetting";

// SKILL_FOLDERS with the user's root replaced by the folders Settings → Agents switches on (as every host resolves it).
export function envSkillFolderPaths(db: PowerLoomDb): Promise<string[]> {
  return skillFoldersOf(db, baseSkillFolders(), userSkillsRoot());
}

// Where the user's skills root (SKILLS_PATH on the PC) is mounted; null when this install has none.
export function userSkillsRoot(): string | null {
  return process.env.USER_SKILLS_ROOT?.trim() || null;
}

export function baseSkillFolders(): string[] {
  return (process.env.SKILL_FOLDERS ?? "").split(":").filter(Boolean);
}
