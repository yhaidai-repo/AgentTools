import type { SkillFolderEntry } from "./SkillFolderEntry";

// Settings → Agents → Skill folders (config key skills:folders): the user's folders in search order, and the one an
// upload or a new skill goes to. Read by the API (SkillFolders) and every TS host, so all search the same folders.
export interface SkillFolderSetting {
  folders: SkillFolderEntry[];
  uploadFolder: string;
}
