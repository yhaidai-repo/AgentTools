import { shellQuote } from "@agenttools/runtime";
import type { CustomizationLook } from "@agenttools/runtime";

const AGENT_FOLDER_NAMES = "-iname .claude -o -iname .codex -o -iname .agents";
const LISTED = 20;
const PROCESSES = "#PROCESSES";
const FOLDERS = "#FOLDERS";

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

/** The one command of the look before a skill or sub-agent starts, run by the runner's own shell (no profile of the agent's): the left-over processes, then the
 *  agent-folder names found below `root` (the top-level `.git`, `.claude`, `.codex` and `.agents` pruned: the first is git's, the others the runner's, read-only) and
 *  anywhere in the run's git dir (`runRepo`; a link in the worktree can lead there, and it is the one place besides the worktree the runner sees at the same path),
 *  then the left-over processes again. A writer that is alive during the folder search is seen by the second listing, whatever it did meanwhile. Names are printed
 *  NUL-separated and turned into lines with a newline in a name made a `?`, so no name can pass for a marker line. */
export function customizationLookCommand(root: string, runRepo: string | null): string {
  const quoted = shellQuote(root);
  const nested = `find ${quoted} \\( -path ${quoted}/.git -o -path ${quoted}/.claude -o -path ${quoted}/.codex -o -path ${quoted}/.agents \\) -prune -o \\( ${AGENT_FOLDER_NAMES} \\) -print0 2>/dev/null | tr '\\0\\n' '\\n?' | head -n ${LISTED}`;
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
