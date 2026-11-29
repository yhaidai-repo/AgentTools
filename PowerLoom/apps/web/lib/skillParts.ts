import { FAILSAFE_SCHEMA, load } from "js-yaml";
import type { LineRange } from "@/app/agents/skills/models/LineRange";
import type { SkillLink } from "@/app/agents/skills/models/SkillLink";
import type { SkillParts } from "@/app/agents/skills/models/SkillParts";

// The editor runs this in the browser, so nothing here may reach the server (the database, the file system).

export const SKILL_FILE_NAME = "SKILL.md";

// The link form agents' runs preload (AgentRuntime's skillReferences).
const MARKDOWN_LINK = /\[[^\]]*\]\((?:<([^>]+)>|([^\s)]+))(?:\s+"[^"]*")?\)/g;
const CODE_FENCE = /^\s*(`{3,}|~{3,})/;
const INLINE_CODE = /(`+)[\s\S]*?\1/g;
// A web address, a mail address or a place in this page: nothing in the skill's folder.
const OUTSIDE_LINK = /^([a-z][a-z0-9+.-]*:|#|\/\/)/i;
// The files a skill may hold that aren't text (images and PDFs, as uploads allow them).
const NOT_TEXT = /\.(png|jpe?g|gif|webp|svg|ico|pdf|zip)$/i;

export function skillParts(content: string): SkillParts {
  const lines = content.split(/\r\n?|\n/);
  const closing = closingLine(lines);
  const frontmatter = closing === null ? null : { from: 1, to: closing + 1 };
  const bodyFrom = frontmatter ? frontmatter.to + 1 : 1;
  const bodyLines = lines.slice(bodyFrom - 1);
  const fields = frontmatter ? yamlFields(lines.slice(1, frontmatter.to - 1)) : null;
  const metadata = mapField(fields, "metadata");

  return {
    frontmatter,
    isUnclosed: isOpening(lines[0]) && closing === null,
    body: rangeFrom(bodyFrom, lines.length),
    bodyText: bodyLines.join("\n"),
    isValidYaml: frontmatter === null || fields !== null,
    name: textField(fields, "name"),
    description: textField(fields, "description"),
    category: textField(metadata, "category") || null,
    audience: textField(metadata, "audience") || null,
    replacedBy: textField(metadata, "replaced-by") || null,
    nameLine: fieldLine(lines, frontmatter, "name"),
    descriptionLine: fieldLine(lines, frontmatter, "description"),
    links: skillLinks(bodyLines, bodyFrom),
  };
}

export function estimateTokens(chars: number, charsPerToken: number): number {
  return Math.ceil(chars / charsPerToken);
}

export function isTextFile(path: string): boolean {
  return !NOT_TEXT.test(path);
}

export function isMarkdownFile(path: string): boolean {
  return path.toLowerCase().endsWith(".md");
}

// The index of the --- line that closes the frontmatter; null when the text doesn't open one or never closes it.
function closingLine(lines: string[]): number | null {
  if (!isOpening(lines[0])) {
    return null;
  }

  const index = lines.findIndex((line, position) => position > 0 && line.startsWith("---"));

  return index < 0 ? null : index;
}

function isOpening(line: string): boolean {
  return line === "---";
}

function rangeFrom(from: number, to: number): LineRange | null {
  return from <= to ? { from, to } : null;
}

// FAILSAFE keeps every value as text, as agents' runs read it.
function yamlFields(lines: string[]): Record<string, unknown> | null {
  try {
    const parsed = load(lines.join("\n"), { schema: FAILSAFE_SCHEMA }) ?? {};

    return asMap(parsed);
  } catch {
    return null;
  }
}

function asMap(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

function mapField(fields: Record<string, unknown> | null, name: string): Record<string, unknown> | null {
  return asMap(fields?.[name]);
}

function textField(fields: Record<string, unknown> | null, name: string): string {
  const value = fields?.[name];

  return typeof value === "string" ? value.trim() : "";
}

function fieldLine(lines: string[], frontmatter: LineRange | null, name: string): number {
  const index = lines.slice(0, frontmatter?.to ?? 0).findIndex((line) => line.startsWith(`${name}:`));

  return index < 0 ? 1 : index + 1;
}

function skillLinks(bodyLines: string[], bodyFrom: number): SkillLink[] {
  return proseLines(bodyLines).flatMap((line, index) => lineLinks(line, bodyFrom + index));
}

// Code blocks and inline code are blanked (columns kept): a link written as an example isn't followed.
function proseLines(lines: string[]): string[] {
  let openFence: string | null = null;

  return lines.map((line) => {
    const fence = CODE_FENCE.exec(line)?.[1] ?? null;
    const isCode = openFence !== null || fence !== null;

    openFence = fenceAfter(openFence, fence);

    return isCode ? "" : line.replace(INLINE_CODE, (code) => " ".repeat(code.length));
  });
}

// A block closes only with a fence of its own character, at least as long as the one that opened it.
function fenceAfter(open: string | null, fence: string | null): string | null {
  if (open === null) {
    return fence;
  }

  return fence?.startsWith(open) ? null : open;
}

function lineLinks(line: string, number: number): SkillLink[] {
  return [...line.matchAll(MARKDOWN_LINK)].flatMap((match) => {
    const written = match[1] ?? match[2];
    const target = decoded(written.split("#")[0]);

    if (OUTSIDE_LINK.test(written) || target === "") {
      return [];
    }

    return [{ line: number, start: match.index, end: match.index + match[0].length, target, path: pathInFolder(target) }];
  });
}

function decoded(target: string): string {
  try {
    return decodeURIComponent(target);
  } catch {
    return target;
  }
}

// "./a/../b.md" → "b.md"; null for a path that starts at the root or climbs out of the folder.
function pathInFolder(target: string): string | null {
  if (target.startsWith("/")) {
    return null;
  }

  const parts: string[] = [];
  const isInside = target.split("/").every((part) => follow(parts, part));

  return isInside ? parts.join("/") : null;
}

// Applies one part of a path to the parts so far; false when it leaves the folder.
function follow(parts: string[], part: string): boolean {
  if (part === "..") {
    return parts.pop() !== undefined;
  }

  if (part !== "" && part !== ".") {
    parts.push(part);
  }

  return true;
}
