import type { FieldRequirement } from "./FieldRequirement";

// One line of the frontmatter schema in a vault's AGENTS.md.
export interface FieldRule {
  key: string;
  /** The enum's values; null when the field takes any value. */
  allowed: string[] | null;
  requirement: FieldRequirement;
}
