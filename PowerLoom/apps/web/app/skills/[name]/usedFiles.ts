import type { SkillFacts } from "@/app/agents/skills/models/SkillFacts";
import type { SkillFolderFile } from "@/app/agents/skills/models/SkillFolderFile";
import type { SkillTokenCounts } from "@/app/agents/skills/models/SkillTokenCounts";
import type { SkillUsedFile } from "@/app/agents/skills/models/SkillUsedFile";
import { isThere } from "@/lib/skillChecks";
import { estimateTokens, isMarkdownFile, isTextFile, SKILL_FILE_NAME, skillParts } from "@/lib/skillParts";

// The folder's other files and the ones the SKILL.md links but the folder lacks; linked ones first.
export function skillUsedFiles(content: string, facts: SkillFacts): SkillUsedFile[] {
  const linked = new Set(skillParts(content).links.flatMap((link) => link.path || []));
  const present = new Set(facts.files.map((file) => file.path));
  const others = facts.files.filter((file) => file.path !== SKILL_FILE_NAME);
  const kept = others.map((file) => keptFile(file, linked.has(file.path), facts.charsPerToken));
  const missing = [...linked].filter((path) => !isThere(path, present)).map(missingFile);

  return [...kept, ...missing].sort((a, b) => Number(b.isLinked) - Number(a.isLinked) || a.path.localeCompare(b.path));
}

export function skillTokenCounts(content: string, facts: SkillFacts): SkillTokenCounts {
  const parts = skillParts(content);
  const preloaded = skillUsedFiles(content, facts).filter((file) => file.isLinked && isMarkdownFile(file.path));

  return {
    always: estimateTokens(parts.description.length, facts.charsPerToken),
    onUse: estimateTokens(parts.bodyText.length, facts.charsPerToken),
    linked: preloaded.reduce((sum, file) => sum + (file.tokens ?? 0), 0),
  };
}

// The size in bytes stands for the characters: close enough for an estimate, and the file isn't read.
function keptFile({ path, size }: SkillFolderFile, isLinked: boolean, charsPerToken: number): SkillUsedFile {
  return { path, size, tokens: isTextFile(path) ? estimateTokens(size, charsPerToken) : null, isLinked };
}

function missingFile(path: string): SkillUsedFile {
  return { path, size: null, tokens: null, isLinked: true };
}
