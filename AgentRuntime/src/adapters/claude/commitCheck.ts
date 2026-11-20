import { posix, relative, isAbsolute, resolve } from "node:path";
import type { CommitPlan } from "../../models/CommitPlan";
import { agentFilesStaged } from "../../repos/agentFilesAdded";
import { agentFilesRefusal, agentWorkingPathsIn } from "../../repos/agentWorkingFiles";
import { git } from "../../repos/git";
import { gitCommand } from "./gitSegment";
import { commandSegments } from "./shellSegments";

// The worktree shell's commit check: an early, best-effort message. Before a shell command that has a `git commit` (or GSD's
// `commit`) runs, what it would commit is worked out from the index, the new files a `-a` or a broad `git add` in the command
// would add, and the paths the command names, and a command that would add the run's working files (.planning, .claude, ...)
// is refused with the paths named. A command can always be written so that this reading misses its paths; the check that
// counts is on what the commit and the branch add (agentFilesAdded, used by RepoCache.commitAll and the hand-over). A file
// the repo already tracks is never refused.

const GSD_COMMIT = /^node(?:\.exe)?\s+["']?[^"'\s]*gsd-tools\.cjs["']?\s+commit(?:\s|$)/i;
const WORD = /"([^"]*)"|'([^']*)'|\S+/g;
// Claude Code's own commit message form: `"$(cat <<'EOF' ... EOF)"`, which is message text and nothing to read as a path.
const MESSAGE_HEREDOC = /"\$\(cat <<'([A-Za-z_]+)'\n(?:(?!\1\n)[^\n]*\n)*?\1\n\)"/g;
// Options of `git commit` that take the next word as their value (a message, a file, a commit, an author).
const COMMIT_OPTIONS_WITH_VALUE = ["-m", "--message", "-F", "--file", "-C", "--reuse-message", "-c", "--reedit-message", "--author", "--date", "-t", "--template", "--cleanup"];
// Words of `git add` that add every new file too (`-u` and `commit -a` add changes to tracked files only, which the repo has).
const ADDS_NEW_FILES = /^(?:-A|--all|\.|:\/|\*)$/;
const NO_TEXT = "";
// A person owns the commits of a run: an agent adds no `Co-Authored-By` trailer (a repo's own rule, set by the person who reviews them).
const CO_AUTHOR_TRAILER = /^\s*Co-Authored-By:/im;
// Options of `git commit` whose value ends up in the message. A message read from a file (`-F`) is not looked at.
const MESSAGE_OPTIONS = ["-m", "--message", "--trailer"];
const CO_AUTHOR_REFUSAL = "The commit message has a Co-Authored-By trailer: commit again with the same message and without it.";

/** Why the commits in a shell command are refused, or null when there is none to refuse. `folder` is the run's worktree. */
export async function commitRefusal(folder: string, command: string): Promise<string | null> {
  const segments = commandSegments(command.replace(MESSAGE_HEREDOC, '""'));

  if (!segments.some(isCommit)) {
    return null;
  }

  if (messageTexts(command, segments).some((text) => CO_AUTHOR_TRAILER.test(text))) {
    return CO_AUTHOR_REFUSAL;
  }

  const plans = segments.map(planOf).filter((plan): plan is CommitPlan => plan !== null);
  const named = plans.flatMap((plan) => plan.named).map((word) => asRepoPath(folder, word));

  return agentFilesRefusal(await candidatePaths(folder, named, plans.some((plan) => plan.stagesBroadly)));
}

// What the commits of the command put in their messages: the heredoc messages and the value of every message or trailer option.
function messageTexts(command: string, segments: string[]): string[] {
  const heredocs = [...command.matchAll(MESSAGE_HEREDOC)].map((match) => match[0]);
  const optionValues = segments.flatMap((segment) => {
    const commit = gitCommand(segment);

    return commit?.subcommand === "commit" ? optionValuesOf(wordsOf(commit.args.join(" "))) : [];
  });

  return [...heredocs, ...optionValues];
}

function optionValuesOf(words: string[]): string[] {
  return words.flatMap((word, index) => {
    const joined = MESSAGE_OPTIONS.find((option) => word.startsWith(`${option}=`));

    if (joined) {
      return [word.slice(joined.length + 1).replace(/^["']/, "")];
    }

    return MESSAGE_OPTIONS.includes(word) && index + 1 < words.length ? [words[index + 1]] : [];
  });
}

function isCommit(segment: string): boolean {
  return GSD_COMMIT.test(segment) || gitCommand(segment)?.subcommand === "commit";
}

// A segment's part in the command: what it names and whether it adds broadly. Null for one that stages and commits nothing.
function planOf(segment: string): CommitPlan | null {
  if (GSD_COMMIT.test(segment)) {
    return { named: wordsAfter(segment, "--files"), stagesBroadly: false };
  }

  const command = gitCommand(segment);

  if (command?.subcommand === "commit") {
    return { named: pathWords(command.args, COMMIT_OPTIONS_WITH_VALUE), stagesBroadly: false };
  }

  if (command?.subcommand === "add") {
    return { named: pathWords(command.args, []), stagesBroadly: command.args.some((word) => ADDS_NEW_FILES.test(word)) };
  }

  return null;
}

// The words of a command: a quoted word is one word, and its quotes are not part of it.
function wordsOf(text: string): string[] {
  return [...text.matchAll(WORD)].map((match) => match[1] ?? match[2] ?? match[0]);
}

// The words that are paths: not options, and not the value of an option that takes one.
function pathWords(args: string[], optionsWithValue: string[]): string[] {
  const words = wordsOf(args.join(" "));
  const isOptionValue = (index: number) => optionsWithValue.includes(words[index - 1] ?? NO_TEXT);

  return words.filter((word, index) => word !== NO_TEXT && !word.startsWith("-") && !isOptionValue(index));
}

function wordsAfter(segment: string, flag: string): string[] {
  const words = wordsOf(segment);
  const start = words.indexOf(flag);

  return start === -1 ? [] : words.slice(start + 1).filter((word) => !word.startsWith("-"));
}

// A path as the repo names it: without git's `:/` (from the top) magic, `..` and `.` resolved, an absolute path inside the
// worktree made relative to it.
function asRepoPath(folder: string, word: string): string {
  const withoutMagic = word.replace(/^:(?:\/|\(top\))/, "");
  const inFolder = isAbsolute(withoutMagic) ? relative(resolve(folder), withoutMagic) : withoutMagic;

  return posix.normalize(inFolder.replace(/\\/g, "/")).replace(/^(?:\.\/)+/, "");
}

// What the commit would carry that is new to the tree: the staged additions; the untracked files git does not ignore, when
// the command adds broadly; and what the command names that the repo does not track.
async function candidatePaths(folder: string, named: string[], stagesBroadly: boolean): Promise<string[]> {
  const staged = await agentFilesStaged(folder).catch(() => []);
  const untracked = stagesBroadly ? await lines(["ls-files", "--others", "--exclude-standard"], folder) : [];
  const tracked = named.length > 0 ? await lines(["ls-files", "--", ...named], folder) : [];
  const isTracked = (path: string) => tracked.some((file) => file === path || file.startsWith(`${path}/`));

  return [...staged, ...agentWorkingPathsIn(untracked), ...named.filter((path) => !ADDS_NEW_FILES.test(path) && !isTracked(path))];
}

async function lines(args: string[], folder: string): Promise<string[]> {
  try {
    return (await git(args, folder)).split("\n").map((line) => line.trim()).filter((line) => line !== "");
  } catch {
    return [];
  }
}
