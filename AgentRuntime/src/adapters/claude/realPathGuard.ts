import { lstat, readlink, realpath } from "node:fs/promises";
import { dirname, isAbsolute, relative, resolve, sep } from "node:path";
import type { ToolPolicy } from "../../models/ToolPolicy";
import type { ToolPolicyCall } from "../../models/ToolPolicyCall";
import type { ToolPolicyDecision } from "../../models/ToolPolicyDecision";

// Claude Code's file tools and the input fields that name the file or folder they act on (Grep's and Glob's pattern is not one).
const FILE_FIELDS: Record<string, string[]> = {
  Read: ["file_path"],
  Edit: ["file_path"],
  Write: ["file_path"],
  NotebookEdit: ["notebook_path"],
  Grep: ["path"],
  Glob: ["path"],
};

/** Keeps a file tool inside the run's folder when the way there goes through a link. The file tools run in the runner, with its
 *  rights, and a run's shell can leave a symbolic link anywhere in its worktree (`ln -s /proc/1/environ x`, then Read x): the path
 *  looks inside the folder and leads out of it. A relative path is relative to the shell's current folder, as the CLI reads it
 *  (`call.cwd`), not to the run's folder; a current folder outside the run's folder gives no relative path a meaning, and it is
 *  denied. Every part of the target's path is resolved, and a target that ends outside the folder after resolving, though it looked
 *  inside before, is denied. An absolute path that looks outside is left to the other guards. A link can be put in the path between
 *  this check and the tool's open: that is why the CLI runs as the sandbox's user, which cannot read what the runner holds. */
export function realPathGuard(folder: string): ToolPolicy {
  return async (call) => {
    const outside = await firstTargetLeadingOut(folder, call);

    return outside === null ? { allow: true } : denied(call.name, outside);
  };
}

async function firstTargetLeadingOut(folder: string, call: ToolPolicyCall): Promise<string | null> {
  const input = (call.input ?? {}) as Record<string, unknown>;
  const targets = (FILE_FIELDS[call.name] ?? []).map((field) => input[field]).filter((value): value is string => typeof value === "string" && value !== "");
  const leads = await Promise.all(targets.map((target) => leadsOut(folder, call.cwd, target)));

  return targets[leads.indexOf(true)] ?? null;
}

async function leadsOut(folder: string, cwd: string | undefined, target: string): Promise<boolean> {
  const root = resolve(folder);
  const base = cwd ? resolve(cwd) : root;

  if (!isAbsolute(target) && !isInside(root, base)) {
    return true;
  }

  const lexical = resolve(base, target);

  return isInside(root, lexical) && (await escapesByLink(root, lexical));
}

async function escapesByLink(root: string, lexical: string): Promise<boolean> {
  try {
    return !isInside(await realpath(root), await resolvedPlace(lexical));
  } catch (error) {
    return isLoop(error) ? true : leaveToTheTool(error);
  }
}

// The real path of the target, or, for one that does not exist yet (a file to write), of its nearest folder that does, plus the rest.
// A link whose target is missing is followed to where a write would create it.
function resolvedPlace(path: string): Promise<string> {
  return realpath(path).catch((error) => resolvedMissing(path, error));
}

async function resolvedMissing(path: string, error: unknown): Promise<string> {
  if (!isMissing(error) || dirname(path) === path) {
    throw error;
  }

  const info = await lstat(path).catch(() => null);

  return info?.isSymbolicLink() ? resolvedPlace(resolve(dirname(path), await readlink(path))) : resolve(await resolvedPlace(dirname(path)), relative(dirname(path), path));
}

// A loop of links leads nowhere the tool may go.
function isLoop(error: unknown): boolean {
  return (error as NodeJS.ErrnoException).code === "ELOOP";
}

// A folder that is not there has no link to follow; the tool reports what it cannot find.
function leaveToTheTool(error: unknown): boolean {
  if (isMissing(error)) {
    return false;
  }

  throw error;
}

function isMissing(error: unknown): boolean {
  const code = (error as NodeJS.ErrnoException).code;

  return code === "ENOENT" || code === "ENOTDIR";
}

function isInside(root: string, path: string): boolean {
  const fromRoot = relative(root, path);

  return fromRoot === "" || (!fromRoot.startsWith("..") && !isAbsolute(fromRoot) && !fromRoot.startsWith(`..${sep}`));
}

function denied(toolName: string, target: string): ToolPolicyDecision {
  return { allow: false, reason: `${toolName} was blocked: ${target} leads out of the run's folder through a symbolic link, or is relative to a folder outside it.` };
}
