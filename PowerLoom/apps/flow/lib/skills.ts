import { listSkills, type SkillCatalog } from "@agenttools/runtime/skills";
import { envSkillFolderPaths } from "@powerloom/core";
import { getDb } from "./db";

// The same folders, in the same order, as the web and the agent-runner, so the choices match what runs can load.
export async function loadSkillCatalog(): Promise<SkillCatalog> {
  return listSkills(await envSkillFolderPaths(getDb()));
}
