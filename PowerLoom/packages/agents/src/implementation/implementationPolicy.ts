import type { ToolPolicy, ToolPolicyCall, ToolPolicyDecision } from "@agenttools/runtime";
import { writeTarget } from "../planning/planningDocsOnly";

const RUN_CONFIG = /(^|[\/])\.planning[\/]config\.json$/;
const SHIP_SKILL = /(^|[:/])gsd[-:]ship$/i;
// A Codex run has no Skill tool: its GSD commands are SKILL.md files it reads, so the ship step is the file of its skill (and
// GSD's ship workflow behind it), named in a file tool's path or a shell command.
const SHIP_FILES = /(?:^|[\\/])(?:skills[\\/]gsd-ship|gsd-core[\\/]workflows[\\/]ship\.md)(?:[\\/]|\s|"|'|$)/i;
// The same by a glob (`skills/gsd-sh*`, `skills/*`): the folder of a skill, or a workflow file, with a wildcard in its name.
const SHIP_GLOBS: { folder: RegExp; name: string }[] = [
  { folder: /skills[\\/]([^\\/\s"']*[*?[][^\\/\s"']*)/gi, name: "gsd-ship" },
  { folder: /workflows[\\/]([^\\/\s"']*[*?[][^\\/\s"']*)/gi, name: "ship.md" },
];
const TARGET_FIELDS = ["file_path", "path", "command"];

// The implementation agent edits the whole worktree (the workspace guard keeps every write inside it), but not the run's
// .planning/config.json (its models and commands are set per run by PowerLoom), and it never runs GSD's ship step: the
// person pushes and opens the pull request (user decision 2026-10-29). The shell already refuses git push.
export const implementationPolicy: ToolPolicy = (call) => configRefusal(call) ?? shipRefusal(call) ?? { allow: true };

function configRefusal(call: ToolPolicyCall): ToolPolicyDecision | null {
  const target = writeTarget(call);

  if (target === null || !RUN_CONFIG.test(target)) {
    return null;
  }

  return { allow: false, reason: `${call.name} was blocked: .planning/config.json is set for this run by PowerLoom (models, build and test commands); don't change it.` };
}

function shipRefusal(call: ToolPolicyCall): ToolPolicyDecision | null {
  if (!isShipStep(call)) {
    return null;
  }

  return { allow: false, reason: "GSD's ship step was blocked: the implementation agent never pushes or opens a pull request; hand the branch over to a person instead." };
}

function isShipStep(call: ToolPolicyCall): boolean {
  const input = (call.input ?? {}) as Record<string, unknown>;
  const skill = input.skill;

  if (call.name === "Skill" && typeof skill === "string") {
    return SHIP_SKILL.test(skill.trim());
  }

  return TARGET_FIELDS.some((field) => typeof input[field] === "string" && namesShipFile(input[field] as string));
}

function namesShipFile(text: string): boolean {
  return SHIP_FILES.test(text) || SHIP_GLOBS.some((entry) => [...text.matchAll(entry.folder)].some((match) => globMatches(match[1], entry.name)));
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
