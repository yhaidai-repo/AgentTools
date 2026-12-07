import type { FieldRequirement } from "../models/FieldRequirement";
import type { FieldRule } from "../models/FieldRule";
import { parseKeyLine } from "./yamlLine";

const FRONTMATTER_HEADING = /^## Frontmatter\b/m;
const VAULT_NOTES_HEADING = /^## Vault notes PowerLoom reads\b/m;
const DRAFTS_MARKER = /\*\*Drafts\*\*/;
const YAML_BLOCK = /^```yaml[ \t]*\n([\s\S]*?)^```/m;
const ENUM_VALUE = /^[A-Za-z][\w-]*$/;
const REQUIREMENTS: Record<string, FieldRequirement> = { required: "always", "required on hub and plan notes": "hubAndPlan" };

// The frontmatter schema of an AGENTS.md; null when the section or its yaml block is missing or has a line that is no field.
export function parseFieldRules(agentsRules: string): FieldRule[] | null {
  const parsed = yamlBlockLines(section(agentsRules, FRONTMATTER_HEADING)).map(parseKeyLine);

  if (parsed.length === 0 || parsed.includes(null)) {
    return null;
  }

  return parsed.map((line) => ({ key: line!.key, allowed: enumValues(line!.value), requirement: REQUIREMENTS[line!.comment] ?? "never" }));
}

// The keys of the draft template in a POWERLOOM.md; null when it is missing or does not parse.
export function parseDraftKeys(powerloomRules: string): string[] | null {
  const vaultNotes = section(powerloomRules, VAULT_NOTES_HEADING);
  const marker = DRAFTS_MARKER.exec(vaultNotes);
  const parsed = yamlBlockLines(marker ? vaultNotes.slice(marker.index) : "").map(parseKeyLine);

  return parsed.length === 0 || parsed.includes(null) ? null : parsed.map((line) => line!.key);
}

// From the heading to the next `## ` one; empty when the heading is missing.
function section(markdown: string, heading: RegExp): string {
  const match = heading.exec(markdown);

  if (!match) {
    return "";
  }

  const rest = markdown.slice(match.index);
  const next = rest.slice(1).search(/^## /m);

  return next < 0 ? rest : rest.slice(0, next + 1);
}

// The first yaml block's lines, without blank and comment lines; none when there is no block.
function yamlBlockLines(markdown: string): string[] {
  const block = YAML_BLOCK.exec(markdown)?.[1] ?? "";

  return block.split("\n").filter((line) => line.trim() && !line.trim().startsWith("#"));
}

// `a | b | c` of bare words; anything else (a placeholder, quoted text, a list) is free text.
function enumValues(value: string): string[] | null {
  const values = value.split(" | ").map((part) => part.trim());

  return values.length > 1 && values.every((part) => ENUM_VALUE.test(part)) ? values : null;
}
