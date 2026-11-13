import { mkdir, readFile, readdir, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { BranchHolder } from "../models/BranchHolder";
import type { BranchHolderFor } from "../models/BranchHolderFor";
import type { RefSnapshot } from "../models/RefSnapshot";

type Git = (args: string[], cwd?: string) => Promise<string>;

const HEADS = "refs/heads/";
const SNAPSHOTS = ".ref-snapshots";
const NOT_A_BRANCH = (): Promise<boolean> => Promise.resolve(false);

// A run's git runs in the repo's shared git dir (its worktree shares it), so an agent can move or delete every other branch's ref and
// `refs/remotes/*` (origin/main is what the next run branches from). The refs are recorded when the run starts and put back when it
// ends, or when the runner restarts after a crash; a branch someone else holds is theirs and is left as it is. `git for-each-ref`
// lists exactly the refs needed, once per record and once per restore.
export class ForeignRefGuard {
  constructor(private readonly root: string, private readonly git: Git) {}

  /** Records the refs of the repo's checkout for the run; call it once the run's worktree is open. */
  async record(repo: string, checkout: string, runId: string, ownBranch: string): Promise<void> {
    const snapshot: RefSnapshot = { repo, checkout, runId, ownBranch, refs: await this.currentRefs(checkout) };
    const file = this.fileOf(runId, repo);
    const temporary = `${file}.${process.pid}.tmp`;

    await mkdir(join(this.root, SNAPSHOTS), { recursive: true });
    await writeFile(temporary, JSON.stringify(snapshot), "utf8");
    await rename(temporary, file);
  }

  /** Puts back every recorded ref that has moved or vanished, except the run's own branch and those `isHeld` says are someone else's.
   *  Returns what it restored; the record is removed. */
  async restore(repo: string, runId: string, isHeld: BranchHolder = NOT_A_BRANCH): Promise<string[]> {
    const file = this.fileOf(runId, repo);
    const snapshot = await this.load(file);

    if (snapshot === null) {
      return [];
    }

    const restored = await this.restoreFrom(snapshot, isHeld);

    await rm(file, { force: true });

    return restored;
  }

  /** After a crash: restores the records of runs that are not live now (their leases are gone with the runner). `holderFor` says, per record,
   *  which branches a person holds (a locked worktree outlives the runner): those are left as they are. */
  async restoreLeftovers(liveRunIds: ReadonlySet<string>, holderFor: BranchHolderFor = () => NOT_A_BRANCH): Promise<string[]> {
    const names = await this.snapshotNames();
    const restored: string[][] = [];

    for (const name of names) {
      restored.push(await this.restoreLeftover(join(this.root, SNAPSHOTS, name), liveRunIds, holderFor));
    }

    return restored.flat();
  }

  private async restoreLeftover(file: string, liveRunIds: ReadonlySet<string>, holderFor: BranchHolderFor): Promise<string[]> {
    const snapshot = await this.load(file);

    return snapshot === null || liveRunIds.has(snapshot.runId) ? [] : this.restore(snapshot.repo, snapshot.runId, holderFor(snapshot));
  }

  private async restoreFrom(snapshot: RefSnapshot, isHeld: BranchHolder): Promise<string[]> {
    const current = await this.currentRefs(snapshot.checkout);
    const restored: string[] = [];

    for (const [ref, oid] of Object.entries(snapshot.refs)) {
      if (current[ref] !== oid) {
        restored.push(...(await this.putBack(snapshot, ref, oid, isHeld)));
      }
    }

    return restored;
  }

  private async putBack(snapshot: RefSnapshot, ref: string, oid: string, isHeld: BranchHolder): Promise<string[]> {
    const isLeftAlone = await this.isTheirs(ref, snapshot, isHeld);

    return !isLeftAlone && (await this.put(snapshot, ref, oid)) ? [ref] : [];
  }

  // The run's own branch moves with the run; another branch that a live run or a person holds moves with them.
  private async isTheirs(ref: string, snapshot: RefSnapshot, isHeld: BranchHolder): Promise<boolean> {
    if (!ref.startsWith(HEADS)) {
      return false;
    }

    const branch = ref.slice(HEADS.length);

    return branch === snapshot.ownBranch || (await isHeld(branch));
  }

  private async put(snapshot: RefSnapshot, ref: string, oid: string): Promise<boolean> {
    try {
      await this.git(["cat-file", "-e", `${oid}^{commit}`], snapshot.checkout);
      await this.git(["update-ref", ref, oid], snapshot.checkout);
      console.warn(`The refs of ${snapshot.repo} changed during run ${snapshot.runId} and were put back: ${ref} to ${oid.slice(0, 12)}.`);

      return true;
    } catch (error) {
      console.error(`Putting ${ref} of ${snapshot.repo} back to ${oid} failed:`, error);

      return false;
    }
  }

  private async currentRefs(checkout: string): Promise<Record<string, string>> {
    const listed = await this.git(["for-each-ref", "--format=%(objectname) %(refname) %(symref)", "refs/heads", "refs/remotes"], checkout);
    const rows = listed.split("\n").map((line) => line.trim().split(" ")).filter(([oid, name, symref]) => oid && name && !symref);

    return Object.fromEntries(rows.map(([oid, name]) => [name, oid]));
  }

  private async load(file: string): Promise<RefSnapshot | null> {
    try {
      return JSON.parse(await readFile(file, "utf8")) as RefSnapshot;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") {
        return null;
      }

      throw error;
    }
  }

  private async snapshotNames(): Promise<string[]> {
    try {
      return (await readdir(join(this.root, SNAPSHOTS))).filter((name) => name.endsWith(".json"));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") {
        return [];
      }

      throw error;
    }
  }

  private fileOf(runId: string, repo: string): string {
    return join(this.root, SNAPSHOTS, `${runId.replace(/[^\w.-]+/g, "_")}--${repo.replace(/[^\w.-]+/g, "_")}.json`);
  }
}
