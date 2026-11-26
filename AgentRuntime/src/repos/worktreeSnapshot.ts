import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { GitRunner } from "../models/GitRunner";
import type { SnapshotPlace } from "../models/SnapshotPlace";
import type { SnapshotScreen } from "../models/SnapshotScreen";
import type { WorktreeSnapshot } from "../models/WorktreeSnapshot";
import { oversizedEdits } from "./oversizedEdits";
import { stageAll } from "./stageAll";

type Git = (args: string[], env?: Record<string, string>) => Promise<string>;

const COMMIT_ID = /^[0-9a-f]{40}$/i;
const MESSAGE = "PowerLoom snapshot of uncommitted edits";
// The same edits on the same commit make the same snapshot: a fixed identity and the base's own commit time.
const IDENTITY = { name: "PowerLoom snapshot", email: "snapshot@powerloom.invalid" };

/** The work tree's uncommitted edits (new files too, ignored ones never) as a commit on `place.base`, built in a temp index that is removed after: the work tree, its
 *  index, its branches and HEAD stay as they are, and no ref is written. A file over the screen's size limit is never added; a secret is screened by its staged content.
 *  Either keeps its committed version (a new one is left out). Without an edit the answer is the base itself. */
export async function snapshotWorkTree(git: GitRunner, place: SnapshotPlace, screen: SnapshotScreen): Promise<WorktreeSnapshot> {
  requireCommitId(place.base);

  const folder = await mkdtemp(join(tmpdir(), "worktree-snapshot-"));
  const indexed: Git = (args, env = {}) => git(args, place.cwd, place.config, { ...place.env, ...env, GIT_INDEX_FILE: join(folder, "index") });

  try {
    return await snapshotIn(indexed, place, screen);
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
}

async function snapshotIn(git: Git, place: SnapshotPlace, screen: SnapshotScreen): Promise<WorktreeSnapshot> {
  const { base } = place;

  await git(["read-tree", base]);

  const oversized = await oversizedEdits(git, place.workTree, base, screen.maxBytes);

  await stageAll(git, false, oversized.skip);

  const secrets = await screenedOut(git, base, screen);

  await keepCommitted(git, base, secrets);

  const tree = (await git(["write-tree"])).trim();
  const isUnchanged = tree === (await git(["rev-parse", `${base}^{tree}`])).trim();

  return { sha: isUnchanged ? base : await commitTree(git, base, tree), base, leftOut: [...oversized.leftOut, ...secrets] };
}

// The added and changed files (a deleted one carries nothing) that the screen calls secrets, looked at one by one.
async function screenedOut(git: Git, base: string, screen: SnapshotScreen): Promise<string[]> {
  const changed = (await git(["diff", "--cached", "--name-only", "--no-renames", "--diff-filter=d", "-z", base])).split("\0").filter(Boolean);
  const isOut: boolean[] = [];

  for (const path of changed) {
    isOut.push(await isScreenedOut(git, path, screen));
  }

  return changed.filter((_, index) => isOut[index]);
}

// The staged content is what the snapshot would take, so that is what is screened (not the file, which may be a link or change meanwhile).
async function isScreenedOut(git: Git, path: string, screen: SnapshotScreen): Promise<boolean> {
  const staged = `:${path}`;

  return screen.isSecret(path, () => git(["cat-file", "blob", staged]));
}

async function keepCommitted(git: Git, base: string, paths: string[]): Promise<void> {
  if (paths.length === 0) {
    return;
  }

  await git(["reset", "--quiet", base, "--", ...paths.map((path) => `:(literal)${path}`)]);
}

async function commitTree(git: Git, base: string, tree: string): Promise<string> {
  const time = `${(await git(["show", "-s", "--format=%ct", base])).trim()} +0000`;
  const env = { GIT_AUTHOR_NAME: IDENTITY.name, GIT_AUTHOR_EMAIL: IDENTITY.email, GIT_AUTHOR_DATE: time, GIT_COMMITTER_NAME: IDENTITY.name, GIT_COMMITTER_EMAIL: IDENTITY.email, GIT_COMMITTER_DATE: time };

  return (await git(["commit-tree", tree, "-p", base, "-m", MESSAGE], env)).trim();
}

function requireCommitId(commit: string): void {
  if (!COMMIT_ID.test(commit)) {
    throw new Error(`Not a full commit id: ${commit}`);
  }
}
