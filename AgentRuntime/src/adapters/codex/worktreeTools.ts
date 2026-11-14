import { z } from "zod";
import { defineTool } from "../../defineTool";
import type { FileResult } from "../../models/FileResult";
import type { ToolDefinition } from "../../models/ToolDefinition";
import type { ToolResult } from "../../models/ToolResult";
import { denial } from "./guardedTools";
import type { WorktreeToolOptions } from "./models/WorktreeToolOptions";
import { worktreeTarget } from "./worktreePaths";
import { WorktreeBash } from "./WorktreeBash";

const DEFAULT_TIMEOUT_MS = 120_000;
const MAX_TIMEOUT_MS = 600_000;
const NO_FILE_HOST = "File tools were blocked: this run's files are read and changed in its sandbox, and no sandbox is reachable (the sandbox service is off or does not answer). The runner's own files are not used.";

// The tools Claude Code has built in for a folder (Read, Edit, Write, Bash), under the same names and fields, offered to a Codex run through its MCP server: its
// own shell and file tools stay off, so these are the only way it reaches the worktree. Every call passes the run's policy first, as in a Claude run's hook, and
// then goes to the run's hosts: the commands to its shell host and the files to its file host (the sandbox), never to the runner's own shell or files.
// Their results are the file or the command's output as it is: no word in it is rewritten.
export function worktreeTools(options: WorktreeToolOptions): ToolDefinition<any>[] {
  return [
    ...(options.read ? [readTool(options)] : []),
    ...(options.edit ? [editTool(options), writeTool(options)] : []),
    ...(options.shell ? [bashTool(options)] : []),
  ];
}

function readTool(options: WorktreeToolOptions): ToolDefinition<any> {
  const lineOffset = z.number().int().positive().optional().describe("First line, 1-based");
  const lineLimit = z.number().int().positive().optional().describe("Number of lines");

  return defineTool({
    name: "Read",
    description: "Reads a file of the worktree, numbered by line. Give a path relative to the worktree.",
    input: { file_path: z.string(), offset: lineOffset, limit: lineLimit },
    annotations: { readOnly: true },
    verbatim: true,
    handler: (input) => onFile(options, "Read", input, (path) => options.files!.read(path, { offset: input.offset, limit: input.limit })),
  });
}

function editTool(options: WorktreeToolOptions): ToolDefinition<any> {
  return defineTool({
    name: "Edit",
    description: "Replaces text in an existing file of the worktree: old_string must occur exactly once, or set replace_all.",
    input: { file_path: z.string(), old_string: z.string(), new_string: z.string(), replace_all: z.boolean().optional() },
    verbatim: true,
    handler: (input) => onFile(options, "Edit", input, (path) => options.files!.edit(path, { oldString: input.old_string, newString: input.new_string, replaceAll: input.replace_all === true })),
  });
}

function writeTool(options: WorktreeToolOptions): ToolDefinition<any> {
  return defineTool({
    name: "Write",
    description: "Writes a whole file of the worktree, creating it and its folders, or replacing it.",
    input: { file_path: z.string(), content: z.string() },
    verbatim: true,
    handler: (input) => onFile(options, "Write", input, (path) => options.files!.write(path, input.content)),
  });
}

// The policy is asked about the path as the tool reaches it (worktreeTarget); then the file host does the work in the sandbox.
async function onFile(options: WorktreeToolOptions, name: string, input: { file_path: string }, action: (absolutePath: string) => Promise<FileResult>): Promise<ToolResult> {
  const target = worktreeTarget(options.cwd, input.file_path);
  const refused = await denial(options.policy, name, { ...input, file_path: target.forPolicy });

  if (refused) {
    return refused;
  }

  if (!options.files) {
    return { text: NO_FILE_HOST, isError: true };
  }

  return answer(await attempt(() => action(target.absolute)));
}

// A command a host route runs in its own way (builds, tests) is answered before the policy sees it, as in a Claude run; a route that fails refuses the command.
// Everything else passes the policy and goes to the shell host.
function bashTool(options: WorktreeToolOptions): ToolDefinition<any> {
  const bash = new WorktreeBash(options.cwd, options.host, options.route, options.signal);

  return defineTool({
    name: "Bash",
    description: "Runs a shell command in the worktree, in your sandbox (no network, no secrets). Any program runs there; git push, fetch, pull, clone and remote are refused (publishing is a person's step). run_in_background starts a process that keeps running; the answer says how to read its output and stop it.",
    input: { command: z.string(), timeout: z.number().int().positive().optional().describe("Milliseconds, at most 600000"), run_in_background: z.boolean().optional() },
    verbatim: true,
    handler: async (input) => {
      const call = { command: input.command, timeoutMs: Math.min(input.timeout ?? DEFAULT_TIMEOUT_MS, MAX_TIMEOUT_MS), background: input.run_in_background === true };

      return (await bash.routed(call)) ?? (await denial(options.policy, "Bash", input)) ?? bash.run(call);
    },
  });
}

async function attempt(action: () => Promise<FileResult>): Promise<FileResult> {
  try {
    return await action();
  } catch (error) {
    return { ok: false, reason: `The file call could not run in the run's sandbox (${(error as Error).message}).` };
  }
}

function answer(result: FileResult): ToolResult {
  return result.ok ? { text: result.text } : { text: result.reason, isError: true };
}
