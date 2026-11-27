import { z } from "zod";
import type { Action } from "../models/Action";
import type { SkillDetail } from "../models/SkillDetail";
import { contentHash } from "../skills/contentHash";
import { loadRevisions } from "../skills/skillRevisions";
import { loadShippedSkill } from "../skills/shippedSkill";

// One skill as its page shows it: the SKILL.md, whether PowerLoom may edit it, and the versions saves replaced.
// A run's agent reads only the skills its run loads, as their instructions.
export const getSkillAction: Action<{ name: string; file?: string }, SkillDetail | { text: string }> = {
  name: "skill.get",
  effect: "read",
  description: "Read a skill's SKILL.md by its name (from skill_list): the full content, its folder, whether PowerLoom may edit it (only its own skills), the content's hash a save passes back, the last 20 versions saves replaced, and for a skill PowerLoom ships when an upgrade last applied it (replacedRevisionId: the revision keeping an edited text that upgrade replaced).",
  input: z.object({ name: z.string().trim().min(1).describe("The skill's name, e.g. www-record") }),
  inRun: {
    description: "Load a skill's instructions, or one of its listed supporting Markdown files with file. Supporting files are relative to that skill, not vault notes. The skills this run can load are listed under Skills in your instructions.",
    input: z.object({
      name: z.string().describe("The skill's name, as listed under Skills"),
      file: z.string().optional().describe("Exact supporting filename listed by skill_get; omit for SKILL.md"),
    }),
  },
  async run(context, input) {
    if (context.callingRun) {
      return context.callingRun.skills.read(input.name, input.file);
    }

    if (!context.skills.read) {
      return { ok: false, error: "Skills can't be read from here (the skill catalog has no reader)." };
    }

    const skill = await context.skills.read(input.name);

    if (!skill) {
      return { ok: false, error: `No skill named ${input.name} in the skill folders.` };
    }

    const revisions = await loadRevisions(context.db, skill.name);
    const shipped = await loadShippedSkill(context.db, skill.name);

    return { ok: true, value: { ...skill, hash: contentHash(skill.content), revisions, shipped } };
  },
};
