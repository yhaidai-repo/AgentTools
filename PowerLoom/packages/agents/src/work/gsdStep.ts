import type { ToolPolicyCall } from "@agenttools/runtime";

const STEP_FILE_FIELDS = ["file_path", "path"];
const COMMAND_FIELD = "command";
const CONTENT_READERS = new Set(["cat", "head", "tail", "less", "more", "sed", "awk", "type", "get-content", "gc", "bat", "source", "."]);
const COMMAND_SEPARATORS = /;|&&|\|\||\||\r?\n|\$\(|`|\(|\)/;

/** Whether the call runs one of GSD's commands (`ship`, `plan-phase`, `execute-phase`): the Skill of that name, or for a
 *  run without the Skill tool (Codex), the command's SKILL.md or GSD's workflow behind it, named in a file tool's path or
 *  read by a shell command. */
export function isGsdStep(call: ToolPolicyCall, step: string): boolean {
  return gsdStepMatch(call, step) !== null;
}

/** What names the GSD step in the call (the Skill, the file or the glob), or null when the call does not run it.
 *  A shell command runs a step only when it reads the step's file: listing the skills is free. */
export function gsdStepMatch(call: ToolPolicyCall, step: string): string | null {
  const input = (call.input ?? {}) as Record<string, unknown>;
  const skill = input.skill;

  if (call.name === "Skill" && typeof skill === "string") {
    return skillPattern(step).test(skill.trim()) ? skill.trim() : null;
  }

  return fileFieldMatch(input, step) ?? commandMatch(input[COMMAND_FIELD], step);
}

function fileFieldMatch(input: Record<string, unknown>, step: string): string | null {
  const texts = STEP_FILE_FIELDS.map((field) => input[field]).filter((value): value is string => typeof value === "string");

  return texts.map((text) => namesStepFileExactly(text, step) ?? globNamesStep(text, step)).find((match) => match !== null) ?? null;
}

function commandMatch(command: unknown, step: string): string | null {
  return typeof command === "string" ? (namesStepFileExactly(command, step) ?? globReadsStep(command, step)) : null;
}

function skillPattern(step: string): RegExp {
  return new RegExp(`(^|[:/])gsd[-:]${escaped(step)}$`, "i");
}

function namesStepFileExactly(text: string, step: string): string | null {
  const files = new RegExp(`(?:^|[\\\\/])(?:skills[\\\\/]gsd-${escaped(step)}|gsd-core[\\\\/]workflows[\\\\/]${escaped(step)}\\.md)(?:[\\\\/]|\\s|"|'|$)`, "i");

  return files.exec(text)?.[0].replace(/^[\\/]|[\s"'\\/]$/g, "") ?? null;
}

// A glob over the skills or workflows folder that can name the step's file, in a segment that runs a content reader.
function globReadsStep(command: string, step: string): string | null {
  const readerSegments = command.split(COMMAND_SEPARATORS).filter((segment) => isContentReader(segment));

  return readerSegments.map((segment) => globNamesStep(segment, step)).find((match) => match !== null) ?? null;
}

function isContentReader(segment: string): boolean {
  const word = segment.trim().split(/\s+/)[0] ?? "";
  const name = word.replace(/^["']|["']$/g, "").split(/[\\/]/).pop()?.toLowerCase().replace(/\.exe$/, "") ?? "";

  return CONTENT_READERS.has(name);
}

function globNamesStep(text: string, step: string): string | null {
  const globs = [
    { folder: /skills[\\/]([^\\/\s"']*[*?[][^\\/\s"']*)/gi, name: `gsd-${step}` },
    { folder: /workflows[\\/]([^\\/\s"']*[*?[][^\\/\s"']*)/gi, name: `${step}.md` },
  ];
  const matches = globs.flatMap((entry) => [...text.matchAll(entry.folder)].filter((match) => globMatches(match[1], entry.name)));

  return matches[0]?.[0] ?? null;
}

// Whether a shell or file glob (`*`, `?`, `[…]`) can name the file.
function globMatches(glob: string, name: string): boolean {
  const pattern = glob.replace(/[.+^${}()|\\]/g, "\\$&").replace(/\*/g, ".*").replace(/\?/g, ".");

  try {
    return new RegExp(`^${pattern}$`, "i").test(name);
  } catch {
    return true;
  }
}

function escaped(step: string): string {
  return step.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
