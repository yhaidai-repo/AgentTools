"use server";

import { saveSkillFoldersAction, type SkillFolderSetting } from "@powerloom/core";
import type { ActionResult } from "@powerloom/ui";
import { revalidatePath } from "next/cache";
import { runConfigAction } from "@/lib/actionContext";
import { missingSkillFolder } from "@/lib/skillFolderChoices";
import { userSkillsRoot } from "@/lib/userSkills";

// Settings → Agents → Skill folders, one for the whole PowerLoom: counts from each run's next skill search. Only the
// app sees the disk, so it checks the folders are there before the action that the MCP tool skill_folders_save runs too.
export async function saveSkillFolders(_previous: ActionResult | null, form: FormData): Promise<ActionResult> {
  const setting = skillFolderSettingOf(form);
  const problem = await skillFoldersOnDiskProblem(setting);

  if (problem) {
    return { ok: false, message: problem };
  }

  const saved = await runConfigAction(saveSkillFoldersAction, setting);

  revalidatePath("/agents");

  return saved.ok ? { ok: true, message: "Saved. Agents search these folders from their next run." } : { ok: false, message: saved.error };
}

// The form posts one "folder" per row in the rows' order, and "enabledFolder" for each row switched on.
function skillFolderSettingOf(form: FormData): SkillFolderSetting {
  const enabled = new Set(form.getAll("enabledFolder").map(String));
  const folders = form.getAll("folder").map(String).map((path) => ({ path, enabled: enabled.has(path) }));

  return { folders, uploadFolder: String(form.get("uploadFolder") ?? "") };
}

async function skillFoldersOnDiskProblem(setting: SkillFolderSetting): Promise<string | null> {
  const root = userSkillsRoot();

  if (!root) {
    return "This install mounts no skills folder.";
  }

  const missing = await missingSkillFolder(root, setting.folders.map((folder) => folder.path));

  return missing === null ? null : `"${missing}" isn't a folder under the skills root: create it or remove it from the list.`;
}
