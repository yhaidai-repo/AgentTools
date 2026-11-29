import type { CatalogTool } from "../models/CatalogTool";
import { EDIT_CODE_GRANT, READ_CODE_GRANT, SHELL_GRANT, SUB_AGENTS_GRANT, WEB_ACCESS_GRANT } from "./toolGrants";

const CLAUDE = "Built-in (Claude)";
const CLAUDE_AND_CODEX = "Built-in (Claude, Codex)";
const CODEX = "Built-in (Codex)";

function builtIn(name: string, summary: string, source: string, grant: string): CatalogTool {
  return { name, summary, source, grants: [grant], chatGrants: null };
}

// The coding CLIs' own tools, held by the agents whose capabilities give them (AgentRuntime's grants of the same names, set by the host's
// defaults and given only to a run with a worktree of its own): Claude's per grant as its adapter lists them (builtInTools.ts), Codex's
// Read, Edit, Write and Bash as the worktree tools of its MCP server (the same grants) and its own live web search for webAccess. No agent
// is given them by default; the "Only granted tools" switch limits PowerLoom's tools, not these.
export const BUILT_IN_CATALOG_TOOLS: CatalogTool[] = [
  builtIn("WebSearch", "Searches the web.", CLAUDE, WEB_ACCESS_GRANT),
  builtIn("WebFetch", "Fetches a web page and reads it.", CLAUDE, WEB_ACCESS_GRANT),
  builtIn("web_search", "Searches the web (Codex's live search).", CODEX, WEB_ACCESS_GRANT),
  builtIn("Read", "Reads a file of the run's worktree.", CLAUDE_AND_CODEX, READ_CODE_GRANT),
  builtIn("Grep", "Searches the files of the run's worktree.", CLAUDE, READ_CODE_GRANT),
  builtIn("Glob", "Finds files of the run's worktree by name.", CLAUDE, READ_CODE_GRANT),
  builtIn("Edit", "Changes a file inside the run's worktree.", CLAUDE_AND_CODEX, EDIT_CODE_GRANT),
  builtIn("Write", "Writes a file inside the run's worktree.", CLAUDE_AND_CODEX, EDIT_CODE_GRANT),
  builtIn("NotebookEdit", "Changes a notebook inside the run's worktree.", CLAUDE, EDIT_CODE_GRANT),
  builtIn("Bash", "Runs a shell command in the run's worktree.", CLAUDE_AND_CODEX, SHELL_GRANT),
  builtIn("Agent", "Starts a sub-agent.", CLAUDE, SUB_AGENTS_GRANT),
];
