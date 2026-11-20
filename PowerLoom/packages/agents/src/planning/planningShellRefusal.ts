import { commandSegments, type ToolPolicyCall, type ToolPolicyDecision } from "@agenttools/runtime";

const SHELL_TOOLS = ["Bash", "PowerShell"];
// Build tools and package managers: in a planning run they only build throwaway projects to probe the toolchain.
const BUILD_TOOLS = ["dotnet", "deno", "npm", "npx", "yarn", "pnpm", "bun", "mvn", "gradle", "cargo", "go", "gradlew", "mvnw", "make", "msbuild", "pytest"];
// What may stand in front of the program a segment runs: variable assignments and wrappers that only time or limit it.
const ASSIGNMENT = /^[A-Za-z_][A-Za-z0-9_]*=/;
const WORD = /(?:"[^"]*"|'[^']*'|[^\s"'])+/g;
const PROGRAM_EXTENSION = /\.(exe|cmd|bat|ps1)$/i;
const WRAPPERS = ["timeout", "time", "env", "nice", "nohup", "command", "exec"];
const WRAPPER_ARGUMENT = /^(-\S*|\d+[smhd]?)$/;

type Refusal = Extract<ToolPolicyDecision, { allow: false }>;

// Run 7006 (2026-11-19) spent about 20 minutes of its planner building and running throwaway C# and Deno projects to learn
// what the toolchain does, on a context of about 300k tokens a turn. The plan's verify steps take the repo's configured
// commands as they are, and the implementation run builds and tests; a planning run only reads. A guard against cost,
// not a security boundary: a build tool hidden in `bash -c` or `$(…)` is not seen.
export function planningShellRefusal(call: ToolPolicyCall): Refusal | null {
  const command = (call.input as { command?: unknown } | null)?.command;

  if (!SHELL_TOOLS.includes(call.name) || typeof command !== "string") {
    return null;
  }

  const tool = commandSegments(commandLines(command)).map(programOf).find((program) => BUILD_TOOLS.includes(program));

  if (!tool) {
    return null;
  }

  return { allow: false, reason: `${call.name} was blocked: a planning run doesn't build, test or run ${tool}. The repo's build and test commands are in .planning/config.json (workflow.build_command, workflow.test_command): use them as they are in the plan's verify steps; the implementation run builds and tests. What only a build would show goes into the plan as an assumption to check.` };
}

// A heredoc's body is text, not commands: with `<<` in the command, only its first line is looked at.
function commandLines(command: string): string {
  return command.includes("<<") ? command.split("\n")[0] : command;
}

// The program a segment runs, without quotes, folder and extension: past variable assignments and wrappers such as `timeout 120`.
function programOf(segment: string): string {
  const words = segment.match(WORD) ?? [];
  let index = 0;

  while (index < words.length && isPrefixWord(words, index)) {
    index += 1;
  }

  return unquoted(words[index] ?? "").split(/[\\/]/).pop()!.replace(PROGRAM_EXTENSION, "").toLowerCase();
}

function isPrefixWord(words: string[], index: number): boolean {
  const word = words[index];
  const follows = index > 0 && WRAPPERS.includes(words[index - 1]);

  return ASSIGNMENT.test(word) || WRAPPERS.includes(word) || (follows && WRAPPER_ARGUMENT.test(word));
}

function unquoted(word: string): string {
  return word.replace(/["']/g, "");
}
