import type { BranchCommit } from "../models/BranchCommit";
import type { SquashOutcome } from "../models/SquashOutcome";
import type { SquashRequest } from "../models/SquashRequest";
import { git } from "./git";

const GIT_TIMEOUT_MS = 60_000;
// The squash writes a commit from a tree that is already there: nothing needs a blob of a partial clone.
const NO_LAZY_FETCH = { GIT_NO_LAZY_FETCH: "1" };
const FIELD = "\u001f";
const MAX_SUMMARY = 100;
// What a summary may already start with that names the item: `#123`, `PBI 123:` (a pull request title in the repo's style).
const ID_PREFIX = /^(?:#\S+|PBI\s+\d+\s*:?)\s*/i;

/** The message of a run's hand-over commit (user rule): `#<id> <summary>`, one line of at most 100 characters of summary and nothing else. An id
 *  the summary already starts with (`#123 …`, `PBI 123: …`) is not repeated. */
export function handOverCommitMessage(id: string | number, summary: string): string {
  const line = summary.replace(/\s+/g, " ").trim().replace(ID_PREFIX, "");

  return `#${id} ${line.slice(0, MAX_SUMMARY).trimEnd()}`;
}

/** The tip of a local branch, read with the runner's guarded git in the worktree; null when there is none. */
export function branchTip(worktree: string, branch: string): Promise<string | null> {
  return revisionOf(worktree, `refs/heads/${branch}`);
}

/** Folds the commits a run made on the worktree's branch into one hand-over commit (KI-023: a run hands over one commit, not one per task, test
 *  step or review fix), with the runner's guarded git in the shared clone and never in a run's own git dir. Only the run's own commits are folded:
 *  those after `since`, the tip the run started from, so a person's local commit or an earlier run's commit keeps its message and author; and never
 *  what is on `origin/<branch>` (pushed history is not rewritten). A run without a commit of its own changes nothing. The commit gets the tip's
 *  tree, so the worktree's files and index stay as they are, and the tip's author; the branch moves from that tip only (compare and swap). */
export async function squashBranch(worktree: string, request: SquashRequest): Promise<SquashOutcome> {
  const tip = await branchTip(worktree, request.branch);

  if (!tip) {
    return { kind: "skipped", reason: `${request.branch} is not a local branch` };
  }

  if (!(await isAncestor(worktree, request.since, tip))) {
    return { kind: "skipped", reason: `${request.branch} no longer descends from ${request.since.slice(0, 12)}, the tip the run started from` };
  }

  const floor = await floorOf(worktree, request, tip);
  const commits = await commitsBetween(worktree, floor, tip);

  if (commits.length === 0) {
    return { kind: "nothing" };
  }

  if (isHandOverCommit(commits, floor, request.message)) {
    return { kind: "kept", sha: tip };
  }

  const sha = await commitTree(worktree, tip, floor, request.message);

  await run(worktree, ["update-ref", `refs/heads/${request.branch}`, sha, tip]);

  return { kind: "squashed", sha, folded: commits.length };
}

// The run's start, or the pushed branch when a person pushed commits of the run (it lies between the start and the tip). A pushed branch that is not
// on the way from the start to the tip (diverged, or older than the start) changes nothing.
async function floorOf(worktree: string, request: SquashRequest, tip: string): Promise<string> {
  const pushed = await revisionOf(worktree, `refs/remotes/origin/${request.branch}`);
  const isPushedRunWork = pushed !== null && (await isAncestor(worktree, request.since, pushed)) && (await isAncestor(worktree, pushed, tip));

  return isPushedRunWork ? pushed : request.since;
}

// Newest first.
async function commitsBetween(worktree: string, floor: string, tip: string): Promise<BranchCommit[]> {
  const log = await run(worktree, ["log", `--format=%H${FIELD}%P${FIELD}%s`, `${floor}..${tip}`]);

  return log.split(/\r?\n/).filter(Boolean).map(commitOf);
}

function commitOf(line: string): BranchCommit {
  const [sha, parents, subject] = line.split(FIELD);

  return { sha, parents: (parents ?? "").split(" ").filter(Boolean), subject: subject ?? "" };
}

function isHandOverCommit(commits: BranchCommit[], floor: string, message: string): boolean {
  const [only] = commits;

  return commits.length === 1 && only.subject === message && only.parents.length === 1 && only.parents[0] === floor;
}

// The tip's tree on top of the floor, written by the tip's author: the person who reviews the branch sees whose work it is.
async function commitTree(worktree: string, tip: string, floor: string, message: string): Promise<string> {
  const [authorName, authorEmail, authorDate, committerName, committerEmail] = (await run(worktree, ["log", "-1", `--format=%an${FIELD}%ae${FIELD}%aI${FIELD}%cn${FIELD}%ce`, tip])).trim().split(FIELD);
  const identity = { GIT_AUTHOR_NAME: authorName, GIT_AUTHOR_EMAIL: authorEmail, GIT_AUTHOR_DATE: authorDate, GIT_COMMITTER_NAME: committerName, GIT_COMMITTER_EMAIL: committerEmail };

  return (await run(worktree, ["commit-tree", `${tip}^{tree}`, "-p", floor, "-m", message], identity)).trim();
}

async function revisionOf(worktree: string, ref: string): Promise<string | null> {
  return outputOrNull(worktree, ["rev-parse", "--verify", "--quiet", `${ref}^{commit}`]);
}

async function isAncestor(worktree: string, ancestor: string, descendant: string): Promise<boolean> {
  return (await outputOrNull(worktree, ["merge-base", "--is-ancestor", ancestor, descendant])) !== null;
}

// git's answer, or null when it said no (a ref that is not there, not an ancestor).
async function outputOrNull(worktree: string, args: string[]): Promise<string | null> {
  try {
    return (await run(worktree, args)).trim();
  } catch {
    return null;
  }
}

function run(worktree: string, args: string[], env: Record<string, string> = {}): Promise<string> {
  return git(args, worktree, [], GIT_TIMEOUT_MS, { ...NO_LAZY_FETCH, ...env });
}
