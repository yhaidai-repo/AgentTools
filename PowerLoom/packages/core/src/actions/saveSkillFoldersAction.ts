import { z } from "zod";
import type { Action } from "../models/Action";
import type { SkillFolderSetting } from "../models/SkillFolderSetting";
import { saveSkillFolderSetting, skillFolderSettingProblem } from "../skills/skillFolderSetting";

// Settings → Agents → Skill folders, one for the whole PowerLoom: which folders of the user's skills root agents search,
// in what order, and where uploads go.
export const saveSkillFoldersAction: Action<SkillFolderSetting, SkillFolderSetting> = {
  name: "skill.folders.save",
  description: "Set the user's skill folders (Settings → Agents → Skill folders), one setting for the whole PowerLoom: the folders under the user's skills root that agents search, in search order, each switched on or off, and the folder uploads and new user skills go to (one that is on). The list replaces the saved one whole, so ask the user for the full list and the upload folder, show them what you will save and save after their yes. Paths are relative to the skills root, joined by `/`; `.` is the root itself.",
  input: z.object({
    folders: z
      .array(z.object({ path: z.string().describe("A folder relative to the skills root; `.` is the root itself"), enabled: z.boolean().describe("Agents search it") }))
      .describe("Every listed folder in search order; replaces the saved list"),
    uploadFolder: z.string().describe("The path of the switched-on folder uploads and new user skills go to"),
  }),
  async run(context, input) {
    const problem = skillFolderSettingProblem(input);

    if (problem) {
      return { ok: false, error: problem };
    }

    await saveSkillFolderSetting(context.db, input);

    return { ok: true, value: input };
  },
};
