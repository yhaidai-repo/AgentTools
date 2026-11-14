import { posix, win32, type PlatformPath } from "node:path";
import type { ToolPolicy } from "../../models/ToolPolicy";
import type { ToolPolicyDecision } from "../../models/ToolPolicyDecision";
import { commitRefusal } from "./commitCheck";
import { isControlPath } from "./controlPaths";
import { publishingLabel } from "./publishingCommands";

// Claude Code's tools that write, with the input field naming the file.
const WRITE_FIELDS: Record<string, string> = {
  Edit: "file_path",
  Write: "file_path",
  NotebookEdit: "notebook_path",
};

const SHELL_TOOLS = ["Bash", "PowerShell"];

// Home can't be resolved here; it is outside the folder in every setup this runtime runs in.
const HOME_WORD = /^(?:~|\$home\b|\$env:userprofile\b|%userprofile%)/i;
// A Git Bash path to a drive (`/d/repo`) on a Windows folder.
const GIT_BASH_DRIVE = /^\/([a-z])(?=\/|$)/i;

// Keeps a run's file tools inside its folder and off the control files, and its shell away from publishing. The shell itself
// runs in the run's sandbox (no network, no secrets, only the worktree mounted), so its commands and paths are not checked.
export function workspaceGuard(folder: string): ToolPolicy {
  return (call) => {
    const input = (call.input ?? {}) as Record<string, unknown>;

    if (SHELL_TOOLS.includes(call.name)) {
      return checkCommand(folder, call.name, String(input.command ?? ""));
    }

    const target = input[WRITE_FIELDS[call.name] ?? ""];

    if (typeof target !== "string") {
      return { allow: true };
    }

    if (isOutside(folder, target)) {
      return outside(call.name, target);
    }

    return isControlTarget(folder, target) ? controlFile(call.name, target) : { allow: true };
  };
}

function isControlTarget(folder: string, target: string): boolean {
  const path = pathModule(folder);

  return isControlPath(path.relative(path.resolve(folder), path.resolve(folder, toFolderStyle(path, target))));
}

export function isOutside(folder: string, target: string): boolean {
  if (HOME_WORD.test(target)) {
    return true;
  }

  const path = pathModule(folder);
  const relative = path.relative(path.resolve(folder), path.resolve(folder, toFolderStyle(path, target)));

  return relative.split(path.sep)[0] === ".." || path.isAbsolute(relative);
}

async function checkCommand(folder: string, toolName: string, command: string): Promise<ToolPolicyDecision> {
  const publishing = publishingLabel(command);

  if (publishing) {
    return { allow: false, reason: `${toolName} was blocked: ${publishing} is not allowed; commit locally and leave publishing to a person.` };
  }

  const refused = await commitRefusal(folder, command);

  return refused ? { allow: false, reason: `${toolName} was blocked: ${refused}` } : { allow: true };
}

function toFolderStyle(path: PlatformPath, target: string): string {
  return path === win32 ? target.replace(GIT_BASH_DRIVE, "$1:") : target;
}

// The folder's own style decides, not the host's: a Windows folder is compared case-insensitively with either slash.
function pathModule(folder: string): PlatformPath {
  return /^(?:[a-z]:|\\\\)/i.test(folder) ? win32 : posix;
}

function controlFile(toolName: string, target: string): ToolPolicyDecision {
  return { allow: false, reason: `${toolName} was blocked: ${target} is a control file of the run (git's own files, Claude's settings and hooks, GSD's tool, Codex's folder); the runner prepares it.` };
}

function outside(toolName: string, target: string): ToolPolicyDecision {
  return { allow: false, reason: `${toolName} was blocked: ${target} is outside the run's folder.` };
}
