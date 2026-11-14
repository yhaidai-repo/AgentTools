import { WORKSPACE } from "@powerloom/sandbox";

export const OUTPUT_DIR = `${WORKSPACE}/.out`;
export const MAX_COMMAND_CHARS = 30_000;
// What a long output keeps in front of and behind the cut note: together with the note they stay under MAX_COMMAND_CHARS.
const HEAD_BYTES = 9_900;
const TAIL_BYTES = 19_900;
const CUT_BYTES = HEAD_BYTES + TAIL_BYTES;

// GSD's tools are named `$HOME/.claude/gsd-core` and `$HOME/.codex/gsd-core` in its skills and workflows; the sandbox's home is its own, so each exec links
// those names to the worktree's copy of the install (a read-only mount of the runner's files). `root` names the argument that holds the worktree's path;
// it is empty for a sandbox without a worktree, which links nothing.
function linkGsdHome(root: string): string {
  // A folder that is a link is left alone (the link would be followed); what the agent left at the name, a real folder included, is removed first (`ln -sfn` would
  // put the link inside it); the link itself is then made fresh.
  return String.raw`if [ -n "${root}" ]; then for tool in .claude .codex; do [ -L "$HOME/$tool" ] || { mkdir -p "$HOME/$tool" && rm -rf -- "$HOME/$tool/gsd-core" && ln -s "${root}/$tool/gsd-core" "$HOME/$tool/gsd-core"; }; done 2>/dev/null; fi`;
}

// The flags of the shell that runs a call's command: the agent's commands run in a login shell (its profile is its own to write); the runner's own commands
// (`plain`) read no profile.
export const LOGIN_SHELL_FLAGS = "-lc";
export const PLAIN_SHELL_FLAGS = "--noprofile --norc -c";

// One shell call. Arguments: $1 the command (never pasted into the script, so no quoting of it can break out), $2 the output file,
// $3 the file that holds the process group's id, $4 the file the command's last folder is written to, $5 the worktree's path (or empty),
// $6 the flags of the shell that runs the command (LOGIN_SHELL_FLAGS or PLAIN_SHELL_FLAGS, fixed by the service, never by the caller). The shell is started
// without BASH_ENV and ENV (a non-interactive bash sources the file BASH_ENV names, before the command, whatever its flags), so that does not rest on the
// variables the container is given alone.
// - The command runs in a session and process group of its own (setsid), its output in a file: a process it leaves running in the
//   background holds the file, not the call's stream, so the call ends with the command. The group is killed when the call ends
//   (or, with the trap, when `timeout` or a cancel ends it), so `cmd &` does not linger.
// - The reply is the output (cut in the middle when long), and on stderr, which the command itself never reaches (it is in the
//   file): the folder the command ended in and the output's size.
export const CALL_SCRIPT = String.raw`
mkdir -p "$(dirname "$2")"
${linkGsdHome("$5")}
# Output files past 64 MB between them: the big ones go, and all but the newest ten, so the next call can write its own (a bomb's output is not worth keeping).
out=$(dirname "$2")
if [ "$(du -sm "$out" | cut -f1)" -ge 64 ]; then
  find "$out" -type f -size +16M -delete
  ls -1t "$out" | tail -n +11 | while read -r old; do rm -f -- "$out/$old"; done
fi
pgidfile=$3
stop_group() { kill -KILL -- "-$(cat "$pgidfile" 2>/dev/null)" 2>/dev/null; }
trap stop_group TERM INT
setsid bash -c 'echo $$ > "$2"; exec env -u BASH_ENV -u ENV bash $3 "$1"' bash "$1" "$3" "$6" < /dev/null > "$2" 2>&1 &
wait $!
code=$?
stop_group
size=$(stat -c %s "$2")
if [ "$size" -le ${MAX_COMMAND_CHARS} ]; then
  cat "$2"
else
  head -c ${HEAD_BYTES} "$2"
  printf '\n\n[… %s characters cut; the whole output is in %s]\n\n' "$((size - ${CUT_BYTES}))" "$2"
  tail -c ${TAIL_BYTES} "$2"
fi
printf '%s\n%s\n' "$(cat "$4" 2>/dev/null)" "$size" >&2
rm -f "$3" "$4"
exit "$code"
`;

// A process that keeps running (a dev server, a watcher), in a terminal: its output goes to the terminal's stream, which the session
// buffers, and to a file. $1 the command, $2 the output file, $3 the file that holds the process group's id: the terminal's process
// is the group's leader, so the group is the process and everything it starts. $4 the worktree's path (or empty).
export const BACKGROUND_SCRIPT = String.raw`mkdir -p "$(dirname "$2")"; echo $$ > "$3"; ${linkGsdHome("$4")}; bash -lc "$1" 2>&1 | tee "$2"`;

/** The command with the line that reports its last folder (`pwd -P`) when it ends, however it ends. */
export function withFolderReport(command: string, folderFile: string): string {
  return `trap 'pwd -P > ${folderFile}' EXIT\n${command}`;
}

/** Kills every process that has a terminal: the terminal sessions (exec_command) and the background processes, and nothing else (a one-shot command has none, and neither has the
 *  sandbox's own main process, which must not die). */
export const KILL_TERMINALS_SCRIPT = "ps -eo pid=,tty= | awk '$2 ~ /^pts/ {print $1}' | xargs -r kill -KILL 2>/dev/null; true";

/** Kills a process group by the id in its file; an unreadable file kills nothing. */
export const KILL_GROUP_SCRIPT = 'kill -"${2:-KILL}" -- "-$(cat "$1" 2>/dev/null)" 2>/dev/null; true';
