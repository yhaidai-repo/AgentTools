import type { ToolPolicyCall } from "@agenttools/runtime";

const TARGET_FIELDS = ["file_path", "path", "command"];

/** Whether the call runs one of GSD's commands (`ship`, `plan-phase`, `execute-phase`): the Skill of that name, or for a
 *  run without the Skill tool (Codex), the command's SKILL.md or GSD's workflow behind it, named in a file tool's path or
 *  a shell command, also by a glob. */
export function isGsdStep(call: ToolPolicyCall, step: string): boolean {
  const input = (call.input ?? {}) as Record<string, unknown>;
  const skill = input.skill;

  if (call.name === "Skill" && typeof skill === "string") {
    return skillPattern(step).test(skill.trim());
  }

  return TARGET_FIELDS.some((field) => typeof input[field] === "string" && namesStepFile(input[field] as string, step));
}

function skillPattern(step: string): RegExp {
  return new RegExp(`(^|[:/])gsd[-:]${escaped(step)}$`, "i");
}

function namesStepFile(text: string, step: string): boolean {
  const files = new RegExp(`(?:^|[\\\\/])(?:skills[\\\\/]gsd-${escaped(step)}|gsd-core[\\\\/]workflows[\\\\/]${escaped(step)}\\.md)(?:[\\\\/]|\\s|"|'|$)`, "i");
  const globs = [
    { folder: /skills[\\/]([^\\/\s"']*[*?[][^\\/\s"']*)/gi, name: `gsd-${step}` },
    { folder: /workflows[\\/]([^\\/\s"']*[*?[][^\\/\s"']*)/gi, name: `${step}.md` },
  ];

  return files.test(text) || globs.some((entry) => [...text.matchAll(entry.folder)].some((match) => globMatches(match[1], entry.name)));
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
