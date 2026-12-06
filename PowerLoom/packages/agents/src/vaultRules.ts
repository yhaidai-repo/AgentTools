import { readFile } from "node:fs/promises";
import { join } from "node:path";

const NOTES_SECTION_HEADING = "## Vault notes PowerLoom reads";

// What a vault's rules are for a prompt: its AGENTS.md (layout, frontmatter, links, certainty) plus the section of its
// POWERLOOM.md that holds the note mechanics (drafts, records, WWW). Either file may be missing.
export async function readVaultRules(vaultRoot: string): Promise<string> {
  const agentsRules = await readFile(join(vaultRoot, "AGENTS.md"), "utf8").catch(() => "(no AGENTS.md)");
  const powerloomText = await readFile(join(vaultRoot, "POWERLOOM.md"), "utf8").catch(() => "");
  const notesSection = sectionOf(powerloomText, NOTES_SECTION_HEADING);

  return notesSection ? `${agentsRules}\n\n${notesSection}` : agentsRules;
}

// The section from its heading up to the next `## ` heading (or the end of the file); "" when there is none.
function sectionOf(text: string, heading: string): string {
  const lines = text.split(/\r?\n/);
  const start = lines.findIndex((line) => line.trimEnd() === heading);

  if (start < 0) {
    return "";
  }

  const next = lines.findIndex((line, index) => index > start && line.startsWith("## "));
  const end = next < 0 ? lines.length : next;

  return lines.slice(start, end).join("\n").trimEnd();
}
