import type { ToolPolicy } from "../../models/ToolPolicy";
import type { ToolPolicyCall } from "../../models/ToolPolicyCall";
import type { ToolPolicyDecision } from "../../models/ToolPolicyDecision";
import type { OwnToolResultScope } from "./models/OwnToolResultScope";
import { isOwnToolResult } from "./ownToolResult";

// Claude Code's file and shell tools, with the input fields that name a path or a command. Grep's `pattern` is the
// text it searches for, not a path, so only Glob's pattern counts.
const TARGET_FIELDS: Record<string, string[]> = {
  Read: ["file_path"],
  Edit: ["file_path"],
  Write: ["file_path"],
  Grep: ["path", "glob"],
  Glob: ["path", "pattern"],
  NotebookEdit: ["notebook_path"],
  Bash: ["command"],
  PowerShell: ["command"],
};

// Where a path segment ends: a separator, quote, shell operator or glob character, or the end of the text.
const END = String.raw`(?=$|[\s/\\"'\`;|&<>()*?,\]])`;
const START = String.raw`(?:^|[\s/\\"'\`=:(\[])`;
// Where an absolute path starts: not after another path segment.
const ROOTED = String.raw`(?:^|[\s"'\`=:(\[;|&<>,])`;

// Files that hold secrets: env files (an example, sample or template env file holds none), keys and certificates,
// .NET user secrets, git remotes with stored credentials, Claude's own login.
const SECRET_FILES: { pattern: RegExp; label: string }[] = [
  { pattern: new RegExp(String.raw`${START}\.env(?!\.(?:example|sample|template)${END})(?:\.[\w.-]+)?${END}`, "i"), label: ".env file" },
  { pattern: new RegExp(String.raw`\.(?:pem|key)${END}`, "i"), label: "key or certificate" },
  { pattern: new RegExp(String.raw`${START}secrets\.json${END}`, "i"), label: "secrets.json" },
  { pattern: new RegExp(String.raw`\.git[/\\]config${END}|${START}\.git-credentials${END}`, "i"), label: "git credentials" },
  { pattern: new RegExp(String.raw`\.claude[/\\]\.credentials\.json${END}`, "i"), label: "Claude credentials" },
  // The repo cache's record of each clone's good config: read by the runner to undo what a run planted, so a run may not change it.
  { pattern: new RegExp(String.raw`${START}\.config-snapshots${END}`, "i"), label: "repo cache snapshots" },
  { pattern: new RegExp(String.raw`${START}\.ref-snapshots${END}`, "i"), label: "repo cache ref records" },
  // The agent-runner's own process files and secret mounts, from the root only (a repo folder called `proc` is fine):
  // /proc/<pid>/environ holds the runner's and the CLI's environment (the database URL, the Claude token); the others hold
  // the Codex sign-in, Claude's login and transcripts, the host's git config and mounted secrets. /proc/1 stays reachable
  // by a path built at run time or from another folder until the shell runs in a sandbox.
  ...[["proc", "process files (/proc)"], ["codex-home", "Codex sign-in"], ["agent-sessions", "Claude login and transcripts"], ["run/secrets", "mounted secrets"], ["user-gitconfig", "host git config"]]
    .map(([folder, label]) => ({ pattern: new RegExp(String.raw`${ROOTED}[/\\]${folder}${END}`, "i"), label })),
];

// Keeps an agent with Claude Code's own tools away from the host's secret files.
export const secretsGuard: ToolPolicy = (call) => {
  const secret = targets(call).map(secretIn).find((label) => label !== null);

  return secret ? denied(call.name, secret) : { allow: true };
};

// The same guard, except that Read and Grep may open the files the Claude CLI saved for this run's own oversized tool results
// (the agent is told to read them). Without a scope (no config dir or no session id of the run) nothing under it is opened.
export function secretsGuardFor(scope: Partial<OwnToolResultScope>): ToolPolicy {
  const { configDir, sessionId } = scope;

  if (!configDir || !sessionId) {
    return secretsGuard;
  }

  return async (call) => ((await isOwnToolResult(call, { configDir, sessionId })) ? { allow: true } : secretsGuard(call));
}

function targets(call: ToolPolicyCall): string[] {
  const input = (call.input ?? {}) as Record<string, unknown>;
  const fields = TARGET_FIELDS[call.name] ?? [];

  return fields.map((field) => input[field]).filter((value): value is string => typeof value === "string");
}

function secretIn(target: string): string | null {
  return SECRET_FILES.find((file) => file.pattern.test(target))?.label ?? null;
}

function denied(toolName: string, label: string): ToolPolicyDecision {
  return { allow: false, reason: `${toolName} was blocked: it targets a secret file (${label}).` };
}
