import { z } from "zod";
import type { Action } from "../models/Action";
import type { CreateSkillInput } from "../models/CreateSkillInput";

const SKILL_NAME = /^[a-z0-9][a-z0-9-]*$/;

// A skill of PowerLoom's own: `<name>/SKILL.md` in PowerLoom's skills folder, with the frontmatter agents choose it
// by. The caller (a chat, the New agent page) has asked what the skill is for before; this command only writes a valid one.
export const createSkillAction: Action<CreateSkillInput, { name: string }> = {
  name: "skill.create",
  description: "Create a PowerLoom skill (a SKILL.md agents may load): its folder name, the one-line description agents choose it by, and its Markdown body (checklists, rules, examples). Refused when a skill of that name exists in any folder. Ask first what the skill is for, when an agent should load it, and what it must contain.",
  input: z.object({
    name: z.string().trim().regex(SKILL_NAME, "lower-case letters, digits and dashes").max(80).describe("The skill's folder name: lower-case letters, digits and dashes"),
    description: z.string().trim().min(10).max(400).describe("The one line agents choose the skill by: what it is for and when to load it"),
    body: z.string().trim().min(20).describe("The skill's Markdown body: checklists, rules, examples"),
    reuseIfUnchanged: z.boolean().optional().describe("True to answer ok, not an error, when the skill exists with exactly this content"),
    inUserFolder: z.boolean().optional().describe("Create it in the user's skills folder instead of PowerLoom's own"),
    category: z.string().trim().regex(SKILL_NAME, "lower-case letters, digits and dashes").max(40).optional().describe("The Skills tab group (frontmatter metadata.category), e.g. engineering"),
  }),
  async run(context, input) {
    const names = await context.skills.names();
    const content = skillFile(input);
    const unchanged = async () => {
      if (!input.reuseIfUnchanged || !context.skills.read) return false;
      const existing = await context.skills.read(input.name);
      return existing?.editable === true && existing.content.replace(/\r\n/g, "\n") === content;
    };

    if (names.includes(input.name)) {
      if (await unchanged()) return { ok: true, value: { name: input.name } };
      return { ok: false, error: `A skill named ${input.name} exists already; edit it on its page instead.` };
    }

    const created = await context.powerloom.createSkill(input.name, content, input.inUserFolder === true);
    // A failed response may follow a successful publication or a concurrent identical retry.
    if (!created.ok && await unchanged()) return { ok: true, value: { name: input.name } };

    return created.ok ? { ok: true, value: { name: input.name } } : created;
  },
};

function skillFile(input: CreateSkillInput): string {
  const category = input.category ? ["metadata:", `  category: ${input.category}`] : [];

  return ["---", `name: ${JSON.stringify(input.name)}`, `description: ${JSON.stringify(input.description.replace(/[\r\n]+/g, " "))}`, ...category, "---", "", input.body.replace(/\r\n/g, "\n"), ""].join("\n");
}
