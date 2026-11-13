import type { ToolDefinition } from "../../models/ToolDefinition";
import { CODEX_GSD_NOTE, codexSkillNames } from "./codexSkillNames";

const PREFIX = "mcp__agent__";

export function neutralCodexToolName(name: string): string {
  return name.startsWith(PREFIX) ? name.slice(PREFIX.length) : name;
}

export function codexToolNamer(tools: ToolDefinition<any>[]): (text: string) => string {
  const names = tools.map((tool) => tool.name).filter((name) => name.includes("_"));

  if (names.length === 0) {
    return (text) => text;
  }

  const pattern = new RegExp("(?<![\\w-])(?:" + names.map(escapePattern).join("|") + ")(?![\\w-])", "g");

  return (text) => text.replace(pattern, (name) => PREFIX + name);
}

/** The words a Codex run reads, in its vocabulary: MCP names for the tools, and for a GSD run `$gsd-x` for GSD's commands. */
export function codexTextRewriter(tools: ToolDefinition<any>[], gsd: boolean): (text: string) => string {
  const names = codexToolNamer(tools);

  return gsd ? (text) => names(codexSkillNames(text)) : names;
}

/** What a Codex run is told after its own prompt: the MCP names of its tools, where its worktree is (the thread itself works in an empty folder), and, for a GSD run, how GSD's commands read. */
export function codexInstructions(prompt: string, tools: ToolDefinition<any>[], run: { gsd?: boolean; worktree?: string } = {}): string {
  const naming = tools.map((tool) => tool.name + " = " + PREFIX + tool.name).join(", ");
  const rewritten = codexTextRewriter(tools, run.gsd === true)(prompt);
  const named = naming ? rewritten + "\n\nCall tools using these MCP names: " + naming + "." : rewritten;
  const located = run.worktree ? named + "\n\n" + worktreeNote(run.worktree) : named;

  return run.gsd ? located + "\n\n" + CODEX_GSD_NOTE : located;
}

function worktreeNote(worktree: string): string {
  return `Your worktree is ${worktree}. Bash starts there and runs in your sandbox; give Read, Edit and Write paths relative to it. You have no other shell and no files outside it.`;
}

function escapePattern(text: string): string {
  return text.replace(/[.*+?^{}()|[\]\\$]/g, "\\$&");
}
