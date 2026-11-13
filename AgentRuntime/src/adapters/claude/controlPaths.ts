// Files that decide what the run's own processes execute, and where git looks: git's own files (a `.git` file or folder at
// any depth, the worktree's pointer to its git dir included, and `.gitmodules`), Claude Code's settings, hooks, agents and skills,
// the MCP servers file, GSD's installed tool, Codex's folder and `.agents` (the CLI's user-level skills folder), and the repo cache's record of its clones' good config (`.config-snapshots`).
// The runner prepares them; the agent's tools never write them. A read-only mode cannot hold them, as these tools run as the
// runner's own user.
const ALWAYS_CONTROL = [".git", ".gitmodules", ".codex", ".agents", ".mcp.json", ".config-snapshots", ".ref-snapshots"];
const CLAUDE_CONTROL_FOLDERS = ["hooks", "gsd-core", "agents", "skills"];
const CLAUDE_SETTINGS = /^settings.*\.json$/;

const AGENT_FOLDERS = [".claude", ".codex", ".agents"];

/** Whether any part of the path is a `.claude`, `.codex` or `.agents` folder name, at any depth and of whatever kind the entry is (a link named so is the folder the CLI
 *  discovers). Names are compared as the file system reads them, like isControlPath. */
export function hasAgentFolder(path: string): boolean {
  return path.split(/[\\/]+/).map(asTheFileSystemReadsIt).some((segment) => AGENT_FOLDERS.includes(segment));
}

/** Whether the path (relative to the run's folder, or any path word) is, or is inside, a control file at any depth. Names are
 *  compared as the file system reads them: case folded, and without the trailing dots and spaces Windows drops or the
 *  `:stream` / `::$DATA` suffix it adds. */
export function isControlPath(path: string): boolean {
  const segments = path.split(/[\\/]+/).map(asTheFileSystemReadsIt).filter((segment) => segment !== "");

  return segments.some((segment, index) => ALWAYS_CONTROL.includes(segment) || (segment === ".claude" && isClaudeControl(segments[index + 1])));
}

function isClaudeControl(name: string | undefined): boolean {
  return name !== undefined && (CLAUDE_CONTROL_FOLDERS.includes(name) || CLAUDE_SETTINGS.test(name));
}

function asTheFileSystemReadsIt(segment: string): string {
  return segment.replace(/:.*$/, "").replace(/[. ]+$/, "").toLowerCase();
}
