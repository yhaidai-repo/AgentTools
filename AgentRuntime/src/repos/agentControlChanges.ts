import { hasAgentFolder } from "../adapters/claude/controlPaths";
import type { ChangedPath } from "../models/ChangedPath";
import type { GitRunner } from "../models/GitRunner";
import { isAgentWorkingPath } from "./agentWorkingFiles";

const GITLINK_MODE = "160000";
const ABSENT = /^0+$/;
const PATHS_PER_LOOKUP = 200;
// A literal path, never a pattern, whatever characters a name holds.
const LITERAL = { GIT_LITERAL_PATHSPECS: "1" };

// ":oldmode newmode oldsha newsha status" of `git log --raw`. A file named like it only adds an entry, never hides one: every real entry is followed by its path.
const RAW_ENTRY = /^:\d{6} (\d{6}) [0-9a-f]+ ([0-9a-f]+) [A-Z]\d*$/;

/** The paths some commit of `base..tip` adds or changes that decide what a later run executes or where git looks, and every gitlink, except a path the
 *  base has exactly so (same mode and content): an agent working or control file at any depth (Claude's and Codex's settings, hooks, agents and skills, the
 *  MCP file, `.gitmodules`, GSD's folders) and anything in or named `.claude` or `.codex` at any depth, a link or a file included (the CLI follows a link
 *  named `.claude` to the skills and agents it finds there, and their front matter can carry hooks). Each commit is looked at, not only the net change, so a file added in one commit and
 *  removed in the next is found too, and a merge is looked at against each parent. A later run that checks the branch out would load them. */
export async function agentControlChanges(git: GitRunner, cwd: string, base: string, tip: string): Promise<string[]> {
  const touched = (await commitChanges(git, cwd, base, tip)).filter(isRisky);
  const known = await baseEntries(git, cwd, base, touched.map((entry) => entry.path));
  const differing = touched.filter((entry) => known.get(entry.path) !== `${entry.mode} ${entry.sha}`);

  return [...new Set(differing.map((entry) => entry.path))].sort();
}

// The runner's git config hides submodule changes from diffs (diff.ignoreSubmodules=all), so they are asked for here.
// `git log -m --raw -z`: a commit's header, then for each changed path the entry and the path (NUL-separated; the first entry of a commit follows a newline).
async function commitChanges(git: GitRunner, cwd: string, base: string, tip: string): Promise<ChangedPath[]> {
  const output = await git(["log", "-m", "--root", "--no-renames", "--raw", "--no-abbrev", "--ignore-submodules=none", "-z", "--format=%H", `${base}..${tip}`], cwd);
  const parts = output.split("\0").map((part) => part.replace(/^\n/, ""));

  return parts.flatMap((part, at) => {
    const entry = RAW_ENTRY.exec(part);

    return entry ? [{ mode: entry[1], sha: entry[2], path: parts[at + 1] ?? "" }] : [];
  });
}

function isRisky(entry: ChangedPath): boolean {
  const isDeleted = ABSENT.test(entry.sha);

  return !isDeleted && entry.path !== "" && (entry.mode === GITLINK_MODE || isAgentWorkingPath(entry.path) || hasAgentFolder(entry.path));
}

// "mode sha" of each path in the base's tree; a path the base lacks is not in the map.
async function baseEntries(git: GitRunner, cwd: string, base: string, paths: string[]): Promise<Map<string, string>> {
  const entries = new Map<string, string>();
  const unique = [...new Set(paths)];

  for (let from = 0; from < unique.length; from += PATHS_PER_LOOKUP) {
    const output = await git(["ls-tree", "-r", "-z", base, "--", ...unique.slice(from, from + PATHS_PER_LOOKUP)], cwd, [], LITERAL);

    output.split("\0").filter((line) => line !== "").forEach((line) => addEntry(entries, line));
  }

  return entries;
}

// "<mode> <type> <sha>\t<path>"
function addEntry(entries: Map<string, string>, line: string): void {
  const tab = line.indexOf("\t");
  const [mode, , sha] = line.slice(0, tab).split(" ");

  entries.set(line.slice(tab + 1), `${mode} ${sha}`);
}
