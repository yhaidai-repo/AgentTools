import type { LineRange } from "./LineRange";
import type { SkillLink } from "./SkillLink";

// A SKILL.md split into what agents load when: the frontmatter always, the body on use, the linked files when needed.
export interface SkillParts {
  /** The frontmatter with both its --- lines; null when it is missing or unclosed. */
  frontmatter: LineRange | null;
  isUnclosed: boolean;
  /** Everything after the frontmatter; null when nothing follows it. */
  body: LineRange | null;
  bodyText: string;
  /** False when the frontmatter isn't YAML with named fields. */
  isValidYaml: boolean;
  name: string;
  description: string;
  category: string | null;
  /** metadata audience: whom the skill is for, as written; null when it declares none. */
  audience: string | null;
  /** metadata replaced-by: the skill an old name hands over to; null for a skill of its own. */
  replacedBy: string | null;
  /** The lines the name: and description: fields are on; 1 when they are missing. */
  nameLine: number;
  descriptionLine: number;
  links: SkillLink[];
}
