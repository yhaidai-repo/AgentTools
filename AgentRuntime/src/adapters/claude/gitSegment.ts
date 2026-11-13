import { isControlPath } from "./controlPaths";

// What a git command of the worktree's shell may be. The check is textual: it reads the words the way a person would, so
// every word that decides what git does (its options, its subcommand, `git config`'s flags) must be plain text that git reads
// as written. A quoted '-c', a $'…' or a backslash is a word git reads differently, so those are refused there.

// Network and remote subcommands; `push` is also refused on its own with a clearer reason (workspaceGuard).
// `update-index` writes the index entries (a mode, a blob made elsewhere) that a later checkout turns into files; `bundle`,
// `archive` and `format-patch` write files of their own, anywhere a path says; `init` makes a repo of the agent's own, with
// its own config, wherever a path says (a worktree removed first, or a folder under it); `apply` and `checkout-index` write
// files to paths a patch or a prefix names.
export const DENIED_GIT_SUBCOMMANDS = ["push", "fetch", "pull", "clone", "remote", "update-index", "bundle", "archive", "format-patch", "init", "init-db", "apply", "checkout-index"];

// Subcommands that write the working tree at the paths they are given: none may be given a control file (settings, hooks, .git).
const WRITES_GIVEN_PATHS = ["mv", "checkout", "restore", "rm", "reset", "clean", "merge-file", "read-tree", "switch", "stash"];

// `git worktree` may add or list: removing, moving, pruning, locking or repairing one is the runner's own (a worktree
// removed under the run is where a repo of the agent's own can be put, and a lock fakes a hold on it).
const WORKTREE_SUBCOMMANDS = ["add", "list"];

// git options that take the next word as their value.
const GIT_OPTIONS_WITH_VALUE = ["-C", "--git-dir", "--work-tree", "--namespace"];
// git's own options that give it config or a program to run: `-c core.hooksPath=…` beats the shell's git settings.
const GIT_CONFIG_OPTIONS = /^(?:-c|--config-env(?:=.*)?|--exec-path(?:=.*)?)$/;
// Options of any subcommand that write a file by name (`git log --output=.git`). Quoted text is a message or a pattern, not
// an option, unless it starts like one: git reads `'--output=.git'` as the option.
// git takes any unique start of an option (`--outpu=x`, `--out=x`), so the start of the word is matched too.
const WRITES_A_FILE = /^--ou(?:t(?:p(?:u(?:t(?:-directory)?)?)?)?)?(?:=.*)?$/;
const QUOTED = /"(?:\\.|[^"\\])*"|'[^']*'/g;
const QUOTED_OPTION = /(?:^|\s)["']--?[a-z]/i;
// The words up to the subcommand are plain.
const PLAIN_WORD = /^[\w./:=@+-]+$/;
// The value of an option like -C is a path (the folder guard checks where it leads): anything but a quote or an expansion.
const PLAIN_VALUE = /^[^'"$`]+$/;

// `git config` has these read forms and no other: `--list` / `list`, `--get`, `--get-all` and `--get-regexp` with a key,
// `get <key>` and a bare key; `-z`, `--null`, `--name-only` and `--show-origin` change only how a read is printed. Any other
// option is refused, as a value-taking one (`--comment`, `--value`, `--default`) can stand where a read flag is looked for.
const CONFIG_PRINT_OPTIONS = /^(?:-z|--null|--name-only|--show-origin)$/;
const CONFIG_LIST_OPTIONS = /^(?:--list|-l|-lz|-zl)$/;
const CONFIG_GET_OPTIONS = /^--get(?:-all|-regexp)?$/;
const CONFIG_KEY = /^[\w.^*+?|[\]\\-]+$/;
const CONFIG_READ_SUBCOMMANDS = ["get", "list"];
// Words that make `git config <word> …` a write or an edit.
const CONFIG_WRITING_WORDS = ["set", "unset", "edit", "add", "rename-section", "remove-section", "replace-all"];

/** Whether the segment is a git command the worktree's shell may run. */
export function isAllowedGit(segment: string): boolean {
  const words = segment.split(/\s+/);

  if (!/^git(?:\.exe)?$/i.test(words[0])) {
    return false;
  }

  const rest = words.slice(1);
  const index = subcommandIndex(rest);

  if (index === -1 || DENIED_GIT_SUBCOMMANDS.includes(rest[index].toLowerCase())) {
    return false;
  }

  return hasPlainStart(rest.slice(0, index + 1)) && !writesAFile(segment) && isAllowedSubcommand(rest[index].toLowerCase(), rest.slice(index + 1));
}

function writesAFile(segment: string): boolean {
  return QUOTED_OPTION.test(segment) || segment.replace(QUOTED, '""').split(/\s+/).some((word) => WRITES_A_FILE.test(word));
}

function hasPlainStart(words: string[]): boolean {
  const isPlain = (word: string, position: number) => (GIT_OPTIONS_WITH_VALUE.includes(words[position - 1] ?? "") ? PLAIN_VALUE.test(word) : PLAIN_WORD.test(word));

  return words.every(isPlain) && !words.some((word) => GIT_CONFIG_OPTIONS.test(word));
}

function isAllowedSubcommand(subcommand: string, after: string[]): boolean {
  if (subcommand === "config") {
    return isConfigRead(after);
  }

  if (WRITES_GIVEN_PATHS.includes(subcommand)) {
    return !after.some((word) => !word.startsWith("-") && isControlPath(word));
  }

  return subcommand === "worktree" ? WORKTREE_SUBCOMMANDS.includes(after.find((word) => !word.startsWith("-")) ?? "") : true;
}

function isConfigRead(words: string[]): boolean {
  const options = words.filter((word) => word.startsWith("-"));
  const names = words.filter((word) => !word.startsWith("-"));
  const subcommand = CONFIG_READ_SUBCOMMANDS.includes(names[0]) ? names[0] : null;
  const keys = subcommand ? names.slice(1) : names;
  const isKnown = options.every((option) => CONFIG_PRINT_OPTIONS.test(option) || CONFIG_LIST_OPTIONS.test(option) || CONFIG_GET_OPTIONS.test(option));
  const hasValidKeys = keys.every((key) => CONFIG_KEY.test(key) && !CONFIG_WRITING_WORDS.includes(key));
  const readFlags = options.filter((option) => CONFIG_LIST_OPTIONS.test(option) || CONFIG_GET_OPTIONS.test(option));

  if (!isKnown || !hasValidKeys || readFlags.length + (subcommand ? 1 : 0) > 1) {
    return false;
  }

  return options.some((option) => CONFIG_LIST_OPTIONS.test(option)) || subcommand === "list" ? keys.length === 0 : keys.length === 1;
}

/** The subcommand and the words after it of a git segment, without the options in front of it; null when it is not git. */
export function gitCommand(segment: string): { subcommand: string; args: string[] } | null {
  const words = segment.split(/\s+/);

  if (!/^git(?:\.exe)?$/i.test(words[0])) {
    return null;
  }

  const rest = words.slice(1);
  const index = subcommandIndex(rest);

  return index === -1 ? null : { subcommand: rest[index].toLowerCase(), args: rest.slice(index + 1) };
}

// The first word after git's own options (`git -C . commit` → `commit`).
function subcommandIndex(words: string[]): number {
  return words.findIndex((word, position) => !word.startsWith("-") && !GIT_OPTIONS_WITH_VALUE.includes(words[position - 1]));
}
