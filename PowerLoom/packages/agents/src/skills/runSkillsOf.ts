import { listSkills, type SkillInfo } from "@agenttools/runtime";
import type { RunSkills } from "@powerloom/core";
import type { AgentDeps } from "../models/AgentDeps";
import { readLoadedSkill } from "./readLoadedSkill";

/** A run's skills: `loaded` gives the ones it loads, and the folders are listed anew on each call. */
export function runSkillsOf(deps: Pick<AgentDeps, "skillFolders">, loaded: () => SkillInfo[]): RunSkills {
  return {
    read: (name, file) => readLoadedSkill(loaded(), name, file),
    summaries: async () => (await listSkills(await deps.skillFolders())).skills,
  };
}
