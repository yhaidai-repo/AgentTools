import { shellQuote } from "@agenttools/runtime";
import type { CustomizationLook } from "@agenttools/runtime";
import type { RunWorktree } from "./models/RunWorktree";
import type { StartCommit } from "./models/StartCommit";

const AGENT_FOLDER_NAMES = "-iname .claude -o -iname .codex -o -iname .agents";
const LISTED = 20;
const PROCESSES = "#PROCESSES";
const FOLDERS = "#FOLDERS";
const OBJECT_NAME = /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/;

export function unchangedScriptOf(runRepo: string | null, start: StartCommit | null): string | null {
  return runRepo !== null && start !== null && OBJECT_NAME.test(start.commit) ? unchangedFolderScript(runRepo, start) : null;
}

// Exit 0 when the folder (`$2`, below the root `$1`) holds exactly what the start commit tracks there, and nothing else: it is repo content, not something the run wrote.
// Every other outcome is a difference, so the folder stays listed: nothing tracked there, a failed git, a file with another hash, an extra or a missing file, a
// symbolic link or any entry that is not a regular file. Two digests are compared, so a name with a newline cannot make two lists look alike.
// The commit is read from the shared clone's object store alone (the run's own objects are the agent's to write, so a forged object could pass for the commit), with no
// replace refs, no config of the agent's and no filter or attribute: `hash-object --no-filters` hashes the bytes on disk.
// The outer find replaces every `{}` inside the script it runs, so the inner one is written in two parts.
function unchangedFolderScript(runRepo: string, start: StartCommit): string {
  const tracked = `git ls-tree -r -z --full-tree ${start.commit} -- "$rel"`;

  return [
    `export GIT_DIR=${shellQuote(runRepo)} GIT_OBJECT_DIRECTORY=${shellQuote(start.objectsDir)} GIT_ALTERNATE_OBJECT_DIRECTORIES= GIT_NO_REPLACE_OBJECTS=1 GIT_LITERAL_PATHSPECS=1 GIT_CONFIG_NOSYSTEM=1 GIT_CONFIG_GLOBAL=/dev/null`,
    'rel=${2#"$1"/}',
    `[ -n "$(${tracked} | head -c 1)" ] || exit 1`,
    '[ -z "$(find "$2" ! -type f ! -type d -print -quit)" ] || exit 1',
    `want=$(${tracked} | sed -z 's/^100[0-9][0-9][0-9] blob \\([0-9a-f]*\\)\\t/\\1 /' | sort -z | sha256sum)`,
    `have=$(find "$2" -type f -exec sh -c 'root=$1; shift; for file; do printf "%s %s\\0" "$(git hash-object --no-filters -- "$file")" "\${file#"$root"/}"; done' sh "$1" '{'} + | sort -z | sha256sum)`,
    '[ "$want" = "$have" ]',
  ].join("\n");
}

/** The start commit of a mounted worktree, or null when it has none (then every nested folder is listed). */
export function startCommitOf(worktree: RunWorktree): StartCommit | null {
  return worktree.startCommit && worktree.objectsDir ? { commit: worktree.startCommit, objectsDir: worktree.objectsDir } : null;
}

// The processes an earlier shell call left running in the sandbox: every one except PID 1, the container's main process (`sleep infinity`, the first child of PID 1:
// the lowest pid whose parent is 1), and the look itself with its process group and every process above it (what `docker exec` runs around it). A line is
// `<pid> <command line>`, at most five. The look fails when the main process cannot be found: it then has nothing it can stand behind.
const LEFTOVER_FUNCTION = [
  "leftover() {",
  "  own=$(ps -o pgid= -p $$ | tr -d ' ')",
  "  keep=' 1 '",
  "  p=$$",
  "  while [ -n \"$p\" ] && [ \"$p\" -gt 1 ]; do keep=\"$keep$p \"; p=$(ps -o ppid= -p \"$p\" | tr -d ' '); done",
  "  main=$(ps -eo pid=,ppid= | while read p pp; do if [ \"$pp\" = 1 ] && [ \"$p\" != 1 ]; then echo \"$p\"; fi; done | sort -n | head -n 1)",
  "  if [ -z \"$main\" ] || [ -z \"$own\" ]; then echo \"no main process found\" >&2; exit 3; fi",
  "  keep=\"$keep$main \"",
  "  ps -eo pid=,pgid=,args= | while read p g args; do case \"$keep\" in *\" $p \"*) ;; *) if [ \"$g\" != \"$own\" ]; then echo \"$p $args\"; fi;; esac; done | head -n 5",
  "}",
].join("\n");

/** The folders below `root` (the top-level `.git`, `.claude`, `.codex` and `.agents` pruned) named like an agent folder, NUL-separated into lines. With `unchanged`, a folder it
 *  accepts (exit 0 for the root and the folder) is repo content and is not listed. */
export function nestedFoldersCommand(root: string, unchanged: string | null): string {
  const quoted = shellQuote(root);
  const skipUnchanged = unchanged === null ? "" : ` ! -exec sh -c ${shellQuote(unchanged)} sh ${quoted} {} \\;`;

  return `find ${quoted} \\( -path ${quoted}/.git -o -path ${quoted}/.claude -o -path ${quoted}/.codex -o -path ${quoted}/.agents \\) -prune -o \\( ${AGENT_FOLDER_NAMES} \\)${skipUnchanged} -print0 2>/dev/null | tr '\\0\\n' '\\n?' | head -n ${LISTED}`;
}

/** The one command of the look before a skill or sub-agent starts, run by the runner's own shell (no profile of the agent's): the left-over processes, then the
 *  agent-folder names found below `root` (the top-level `.git`, `.claude`, `.codex` and `.agents` pruned: the first is git's, the others the runner's, read-only) and
 *  anywhere in the run's git dir (`runRepo`; a link in the worktree can lead there, and it is the one place besides the worktree the runner sees at the same path),
 *  then the left-over processes again. A writer that is alive during the folder search is seen by the second listing, whatever it did meanwhile. Names are printed
 *  NUL-separated and turned into lines with a newline in a name made a `?`, so no name can pass for a marker line. With a `start` commit, a nested folder that holds exactly
 *  what that commit tracks there is the repo's own content and is not listed; any difference keeps it listed. The folders of the git dir are always listed. */
export function customizationLookCommand(root: string, runRepo: string | null, start: StartCommit | null = null): string {
  const nested = nestedFoldersCommand(root, unchangedScriptOf(runRepo, start));
  const inGitDir = runRepo === null ? [] : [`find ${shellQuote(runRepo)} \\( ${AGENT_FOLDER_NAMES} \\) -print0 2>/dev/null | tr '\\0\\n' '\\n?' | head -n ${LISTED}`];

  return [LEFTOVER_FUNCTION, `echo '${PROCESSES}'`, "leftover", `echo '${FOLDERS}'`, nested, ...inGitDir, `echo '${PROCESSES}'`, "leftover", "exit 0"].join("\n");
}

/** What the look printed: the folders, and the processes of both listings (a process seen by either counts). */
export function parseCustomizationLook(output: string): CustomizationLook {
  const folders: string[] = [];
  const processes = new Set<string>();
  let section = "";

  for (const line of output.split("\n").map((entry) => entry.trim()).filter((entry) => entry !== "")) {
    if (line === PROCESSES || line === FOLDERS) {
      section = line;
    } else if (section === FOLDERS) {
      folders.push(line);
    } else if (section === PROCESSES) {
      processes.add(line);
    }
  }

  return { folders, processes: [...processes] };
}
