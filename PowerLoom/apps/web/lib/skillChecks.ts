import type { SkillCheckInput } from "@/app/agents/skills/models/SkillCheckInput";
import type { SkillLink } from "@/app/agents/skills/models/SkillLink";
import type { SkillParts } from "@/app/agents/skills/models/SkillParts";
import type { SkillProblem } from "@/app/agents/skills/models/SkillProblem";
import type { SkillProblemSeverity } from "@/app/agents/skills/models/SkillProblemSeverity";
import { estimateTokens, isMarkdownFile, SKILL_FILE_NAME, skillParts } from "./skillParts";

// The longest description skill hosts accept, and the length from which it costs every run noticeably.
const MAX_DESCRIPTION_CHARS = 1024;
const LONG_DESCRIPTION_CHARS = 400;
// A larger body belongs in files the agent reads only when it needs them.
const MAX_BODY_LINES = 500;
const MAX_BODY_TOKENS = 5000;
// Agents choose a skill by its description, so it should say when.
const WHEN_TO_USE = /\b(use|when|trigger)/i;

const SEVERITY_RANK: Record<SkillProblemSeverity, number> = { error: 0, warning: 1, info: 2 };

// Every problem of a SKILL.md, by line, the most severe of a line first.
export function skillProblems(input: SkillCheckInput): SkillProblem[] {
  const parts = skillParts(input.content);
  const problems = [
    ...frontmatterProblems(parts, input.folderName),
    ...bodyProblems(parts, input.charsPerToken),
    ...linkProblems(parts.links, input),
    ...unlinkedFileProblems(parts.links, input),
    ...input.shadowedLabels.map((label) => warning(parts.nameLine, `hides ${label}'s copy`)),
  ];

  return problems.sort((a, b) => a.line - b.line || SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity]);
}

// The fields are checked only in a frontmatter that can be read.
function frontmatterProblems(parts: SkillParts, folderName: string): SkillProblem[] {
  if (!parts.frontmatter) {
    return [error(1, parts.isUnclosed ? "frontmatter isn't closed with ---" : "no frontmatter: start with ---, name: and description:")];
  }

  if (!parts.isValidYaml) {
    return [error(1, "frontmatter isn't valid YAML")];
  }

  return [...nameProblems(parts, folderName), ...descriptionProblems(parts), ...categoryProblems(parts)];
}

function nameProblems(parts: SkillParts, folderName: string): SkillProblem[] {
  if (parts.name === "") {
    return [warning(parts.nameLine, "name: is missing")];
  }

  return parts.name === folderName ? [] : [error(parts.nameLine, `name doesn't match the folder "${folderName}"`)];
}

function descriptionProblems(parts: SkillParts): SkillProblem[] {
  const { description, descriptionLine } = parts;

  if (description === "") {
    return [error(descriptionLine, "description: is missing")];
  }

  const cue = WHEN_TO_USE.test(description) ? [] : [warning(descriptionLine, "description doesn't say when to use it")];

  return [...descriptionLengthProblems(description.length, descriptionLine), ...cue];
}

function descriptionLengthProblems(length: number, line: number): SkillProblem[] {
  if (length > MAX_DESCRIPTION_CHARS) {
    return [error(line, `description is over ${MAX_DESCRIPTION_CHARS} characters (${length})`)];
  }

  return length > LONG_DESCRIPTION_CHARS ? [warning(line, `description is long (${length} characters) and always in context`)] : [];
}

function categoryProblems(parts: SkillParts): SkillProblem[] {
  return parts.category ? [] : [info(1, "no category: listed under Other")];
}

function bodyProblems(parts: SkillParts, charsPerToken: number): SkillProblem[] {
  const lines = parts.bodyText.trimEnd().split("\n").length;
  const tokens = estimateTokens(parts.bodyText.length, charsPerToken);
  const isTooLong = lines > MAX_BODY_LINES || tokens > MAX_BODY_TOKENS;

  return isTooLong ? [warning(parts.body?.from ?? 1, `long body (${lines} lines, ~${tokens} tokens): move detail to references/`)] : [];
}

function linkProblems(links: SkillLink[], input: SkillCheckInput): SkillProblem[] {
  const files = new Set(input.files.map((file) => file.path));

  return links.flatMap((link) => linkProblem(link, files));
}

function linkProblem(link: SkillLink, files: Set<string>): SkillProblem[] {
  if (link.path === null) {
    return [error(link.line, `link leaves the skill's folder: ${link.target}`)];
  }

  if (!isThere(link.path, files)) {
    return [error(link.line, `linked file is missing: ${link.target}`)];
  }

  return isMarkdownFile(link.path) ? [] : [warning(link.line, `agents preload only .md links: ${link.target}`)];
}

// A file, a folder of files, or the skill's folder itself.
export function isThere(path: string, files: Set<string>): boolean {
  return path === "" || files.has(path) || [...files].some((file) => file.startsWith(`${path}/`));
}

function unlinkedFileProblems(links: SkillLink[], input: SkillCheckInput): SkillProblem[] {
  const linked = new Set(links.map((link) => link.path));
  const unlinked = input.files.filter((file) => file.path !== SKILL_FILE_NAME && !linked.has(file.path));

  return unlinked.map((file) => warning(1, `no link reaches ${file.path}`));
}

function error(line: number, message: string): SkillProblem {
  return { line, severity: "error", message };
}

function warning(line: number, message: string): SkillProblem {
  return { line, severity: "warning", message };
}

function info(line: number, message: string): SkillProblem {
  return { line, severity: "info", message };
}
