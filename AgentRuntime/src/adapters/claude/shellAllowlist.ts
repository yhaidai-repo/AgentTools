import { DENIED_GIT_SUBCOMMANDS, isAllowedGit } from "./gitSegment";

// Builds, tests and scripts run in PowerLoom's sandbox (its run_command tool, and the run's ShellRoute for plain build and
// test commands, asked before this list), never on the runner, which lacks their toolchains: the shell of a run in its
// worktree only commits, runs GSD and lists files. Every segment of a pipeline must be one of these.

const LISTING_COMMANDS = ["ls", "dir", "cat", "type", "find", "rg", "grep", "head", "tail", "wc", "pwd"];

/** The worktree shell's rule in the words the agents are told up front (their worktree shell contract) and every
 *  refusal repeats, so instruction and refusal agree. */
export const WORKTREE_SHELL_RULE = `The worktree's shell runs only git (without ${DENIED_GIT_SUBCOMMANDS.join(", ")}, without -c, --config-env, --exec-path and --output, and \`git config\` only to read a value), GSD's node tool and listing commands (${LISTING_COMMANDS.join(", ")}). A plain build or test command (dotnet build, dotnet test, npm test, npm run build, or the repo's configured command), alone or after one \`cd <folder> &&\` and with output filters at most, runs in the sandbox. Everything else is refused: edit files with Edit or Write, and run other scripts with run_command if you have it.`;
const REASON = `is not allowed in the worktree's shell. ${WORKTREE_SHELL_RULE}`;
// A listing command stops being read-only when it runs something per file, writes a file, or names a program to run (rg --pre).
// The root folder as an argument makes a listing command read everything, /proc/1/environ included.
const SEARCHES_THE_ROOT = /\s\/(?=\s|$)/;
const LISTING_WRITES = /\s-(?:exec|execdir|ok|okdir|delete|fls|fprint\w*)\b|\s--(?:pre|pre-glob|hostname-bin)\b/i;

const GSD_TOOLS = /^node(?:\.exe)?\s+["']?[^"'\s]*gsd-tools\.cjs["']?(?:\s|$)/i;
const GSD_CORE = /^npx(?:\.cmd)?\s+(?:(?:-y|--yes)\s+)?gsd-core(?:\s|$)/i;

// Command substitution runs a hidden command. Claude Code's own commit message form (`"$(cat <<'EOF' … EOF)"`) is the one
// substitution let through, and only whole: the substitution must end at the heredoc's terminator, then `)"`. Anything between
// the terminator and the `)` would run. The message is set aside before the command is checked, so what it says is not read
// as part of the command.
const COMMIT_MESSAGE = /"\$\(cat <<'([A-Za-z_]+)'\n(?:(?!\1\n)[^\n]*\n)*?\1\n\)"/g;
const SUBSTITUTION = /\$\(|`/;

// A redirect writes a file (`git show HEAD:x > .claude/settings.json`). The ones that don't: into the null device, and
// between file descriptors (`2>&1`). Quoted text, a commit message with an arrow, is no redirect.
const QUOTED_TEXT = /"(?:\\.|[^"\\])*"|'[^']*'/g;
const HARMLESS_REDIRECT = /\d*>&(?:\d+|-)(?![\w./-])|&>>?\s*\/dev\/null(?=\s|$)|\d*>>?\s*(?:\/dev\/null|nul|\$null)(?=\s|$)/g;

// Quoted text is one piece, so a `;` or `|` inside a commit message doesn't split the command. A single `&` runs the command
// before it in the background and the next one beside it: `git status & sh x.sh` is two segments, and each is checked.
const PIECES = /"(?:\\.|[^"\\])*"|'[^']*'|&&|\|\||[;|\n]|[^"';|&\n]+|&/g;
const SEPARATORS = ["&&", "||", ";", "|", "\n", "&"];
// `2>&1` and `&>` are redirects, not separators: their `&` is set aside while the command is cut up.
const DESCRIPTOR_AMPERSAND = "\u0001";

/** Why a shell command may not run in the worktree, or null when every segment is allowed. */
export function shellRefusal(command: string): string | null {
  const checked = command.replace(COMMIT_MESSAGE, '""');
  const refused = hasBackslashOutsideQuotes(checked) ? checked : commandSegments(checked).find((segment) => !isAllowedSegment(segment));

  return refused === undefined ? null : `${firstWord(refused) || "This command"} ${REASON}`;
}

// A backslash outside quotes turns the next character into itself, a quote included: `git status \"; rm -f .git; #"` is, to
// the shell, a command followed by another, and, to a check that reads quotes, one quoted string. Nobody needs one on Linux.
function hasBackslashOutsideQuotes(command: string): boolean {
  return command.replace(QUOTED_TEXT, '""').includes("\\");
}

export function commandSegments(command: string): string[] {
  const segments = [""];
  const protectedCommand = command.replace(/>&/g, `>${DESCRIPTOR_AMPERSAND}`).replace(/&>/g, `${DESCRIPTOR_AMPERSAND}>`);

  for (const piece of protectedCommand.match(PIECES) ?? []) {
    if (SEPARATORS.includes(piece)) {
      segments.push("");
    } else {
      segments[segments.length - 1] += piece;
    }
  }

  return segments
    .map((segment) => segment.split(DESCRIPTOR_AMPERSAND).join("&").trim().replace(/^\(+\s*/, "").replace(/\)+$/, "").trim())
    .filter((segment) => segment !== "");
}

function isAllowedSegment(segment: string): boolean {
  if (SUBSTITUTION.test(segment) || expandsOutsideQuotes(segment) || writesAFile(segment)) {
    return false;
  }

  return isAllowedGit(segment) || GSD_TOOLS.test(segment) || GSD_CORE.test(segment) || isReadOnlyListing(segment);
}

// An unquoted `$` expands to something the text check can not see: `$IFS` is a space, so `cat a$IFS/proc/1/environ` is two
// words to the shell and one to this check; `${IFS}` and `$'…'` do the same. Inside double quotes a variable is one word and
// stays one, and the commit message form `"$(cat <<'EOF' … EOF)"` is quoted whole.
function expandsOutsideQuotes(segment: string): boolean {
  return segment.replace(QUOTED_TEXT, '""').replace(HARMLESS_REDIRECT, "").includes("$");
}

function writesAFile(segment: string): boolean {
  return segment.replace(QUOTED_TEXT, '""').replace(HARMLESS_REDIRECT, "").includes(">");
}

function isReadOnlyListing(segment: string): boolean {
  return LISTING_COMMANDS.includes(firstWord(segment).toLowerCase()) && !LISTING_WRITES.test(segment) && !SEARCHES_THE_ROOT.test(segment.replace(QUOTED_TEXT, '""'));
}

function firstWord(segment: string): string {
  return segment.split(/\s+/)[0] ?? "";
}
