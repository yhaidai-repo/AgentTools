import type { SkillAudience } from "./models/SkillAudience";

const DECLARED: readonly SkillAudience[] = ["agent", "powerloom"];

// The audience a skill declares in its metadata (audience: agent | powerloom); a skill that declares none is external.
export function skillAudienceOf(declared: string | null): SkillAudience {
  return DECLARED.find((audience) => audience === declared) ?? "external";
}
