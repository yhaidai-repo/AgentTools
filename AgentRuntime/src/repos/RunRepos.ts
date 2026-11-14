import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { promisify } from "node:util";
import type { GitRunner } from "../models/GitRunner";
import type { OpenedRunRepo } from "../models/OpenedRunRepo";
import type { RunImportOutcome } from "../models/RunImportOutcome";
import { RunImportRefusedError } from "../models/RunImportRefusedError";
import type { RunRepoRecord } from "../models/RunRepoRecord";
import { agentControlChanges } from "./agentControlChanges";
import { requirePlainBundle } from "./bundleHeader";
import { refusedWhenGitSaidNo } from "./refusedWhenGitSaidNo";
import { requireWithinLimits } from "./importLimits";
import { giveRunRepoToSandbox } from "./sandboxOwnership";
import { objectFormatOf, refuseReftable } from "./sharedRepoFormat";
import { writeWorktreeText } from "./worktreeFs";

const run = promisify(execFile);
const RUNS = ".runs";
const RECORDS = ".run-records";
const MAX_IMPORTED_COMMITS = 10_000;
const SHOWN_PATHS = 8;
// The settings of a fetch from the bundle file: every object checked, the bundle's local path allowed, and the pack kept as one pack however few objects it
// holds (a few objects are not unpacked one by one, so what lands on disk is never more than the bundle's own size).
const IMPORT_CONFIG = ["transfer.fsckObjects=true", "fetch.fsckObjects=true", "protocol.file.allow=always", "fetch.unpackLimit=1", "transfer.unpackLimit=1"];
const IMPORT_ENV = { GIT_NO_REPLACE_OBJECTS: "1" };
// The run repo's own settings: nothing that runs a program, no automatic gc. They are defaults, not a protection: the sandbox writes this folder (a `commondir`
// file in it makes git read another config, so a planted `core.fsmonitor` can run there), and only the sandbox contains what it runs. The runner never runs git
// with this folder as its git dir (guardedRepoEnv names the shared clone's) and never reads it; it only creates it, takes a verified bundle, and removes it.
const RUN_REPO_CONFIG: [string, string][] = [["core.bare", "false"], ["core.logAllRefUpdates", "false"], ["core.hooksPath", "/dev/null"], ["core.fsmonitor", "false"], ["gc.auto", "0"], ["maintenance.auto", "false"]];

// Each run whose sandbox mounts its worktree gets a git dir of its own (design docs/design/sandbox-shell.md §8): the sandbox writes that, never the
// shared clone's refs, logs, objects or admin dirs. The shared object store is its read-only alternate. What the run committed comes back as a
// bundle the sandbox made: the runner never runs git in the run repo or with it as its git dir, and only the run's own branch is taken.
export class RunRepos {
  /** `root`: the cache folder, `<root>/<repo>/.git` are its clones. `git`: the runner's guarded git. */
  constructor(private readonly root: string, private readonly git: GitRunner) {}

  folderOf(repo: string, runId: string): string {
    return join(dirname(this.root), RUNS, basename(this.root), repo, runId.replace(/[^\w.-]+/g, "_"));
  }

  /** Makes the run's git dir for its branch's tip and points the worktree at it. `sharedAdmin`: the shared clone's admin dir of the worktree, which the
   *  worktree's `.git` file names again when the run's git dir is removed. The index is made from the tip (not copied from the shared admin dir, whose
   *  index is as old as the last time a person or the runner used it, and would revert what earlier runs committed). */
  async open(input: { repo: string; runId: string; branch: string; worktree: string; sharedAdmin: string }): Promise<OpenedRunRepo> {
    const checkout = join(this.root, input.repo);
    const commonDir = join(checkout, ".git");

    await refuseReftable(commonDir);

    const base = (await this.git(["rev-parse", "--verify", `refs/heads/${input.branch}`], checkout)).trim();
    const folder = this.folderOf(input.repo, input.runId);
    const objectsDir = join(commonDir, "objects");

    await rm(folder, { recursive: true, force: true });
    await this.make(folder, { objectsDir, branch: input.branch, base, objectFormat: await objectFormatOf(commonDir) });
    await this.git(["read-tree", base], checkout, [], { GIT_INDEX_FILE: join(folder, "index") });
    await giveRunRepoToSandbox(folder);
    await writeWorktreeText(input.worktree, ".git", `gitdir: ${folder}\n`);
    await this.remember({ repo: input.repo, runId: input.runId, branch: input.branch, base, worktree: input.worktree, runRepo: folder, objectsDir, checkout, sharedAdmin: input.sharedAdmin });

    return { runRepo: folder, objectsDir, base };
  }

  /** Takes the run's branch from the bundle the sandbox made into the shared clone: a plain bundle that holds exactly that one ref, verifies, descends
   *  from the tip the run started at, fits the caps and changes no agent control file; the branch moves from that tip only (compare and swap).
   *  `refs/runs/<runId>` is always removed, and so is any promisor marker a refused fetch left. */
  async import(repo: string, runId: string, bundleFile: string): Promise<RunImportOutcome> {
    const record = await this.recordOf(repo, runId);
    const holder = `refs/runs/${record.runId.replace(/[^\w.-]+/g, "_")}`;
    const promisorsBefore = await promisorMarkers(record.checkout);
    let isTaken = false;

    try {
      await requirePlainBundle(bundleFile);
      await this.requireOneRef(record, bundleFile);
      await this.git(["bundle", "verify", bundleFile], record.checkout).catch((error) => {
        throw refusedWhenGitSaidNo(error, "The run's bundle does not verify");
      });
      await this.git(["fetch", "--no-tags", "--no-write-fetch-head", "--quiet", bundleFile, `+refs/heads/${record.branch}:${holder}`], record.checkout, IMPORT_CONFIG, IMPORT_ENV);

      const outcome = await this.moveBranch(record, holder);

      await this.remember({ ...record, isImported: true });
      isTaken = true;
      await this.refreshWorktreeIndex(record);

      return outcome;
    } finally {
      await this.git(["update-ref", "-d", holder], record.checkout).catch(() => "");

      if (!isTaken) {
        await removeNewPromisorMarkers(record.checkout, promisorsBefore);
      }
    }
  }

  /** The records of runs the runner has not finished with. */
  async records(): Promise<RunRepoRecord[]> {
    const names = await readdir(join(this.root, RECORDS)).catch(() => [] as string[]);

    return (await Promise.all(names.filter((name) => name.endsWith(".json")).map((name) => this.load(join(this.root, RECORDS, name))))).filter((record): record is RunRepoRecord => record !== null);
  }

  /** Marks a run that made no commit as done: there is nothing to take, and its git dir may go. */
  async markNothingToImport(repo: string, runId: string): Promise<void> {
    await this.remember({ ...(await this.recordOf(repo, runId)), isImported: true });
  }

  /** Parks a run whose bundle the runner refused: it is not tried again, and its git dir and record stay for a person. */
  async park(repo: string, runId: string, reason: string): Promise<void> {
    await this.remember({ ...(await this.recordOf(repo, runId)), refusal: reason });
  }

  /** Counts one more failed try to take the run's branch; returns how many there have been. */
  async noteFailedImport(repo: string, runId: string): Promise<number> {
    const record = await this.recordOf(repo, runId);
    const attempts = (record.attempts ?? 0) + 1;

    await this.remember({ ...record, attempts });

    return attempts;
  }

  /** Names the shared clone's admin dir in the worktree's `.git` file again, and keeps the run's git dir and record: for a run whose branch was not taken (its
   *  commits wait in that git dir for a sandbox to bundle them), so a person's git or a later run in the worktree never meets a pointer to a git dir the run
   *  is done with. The bundle is made with the git dir named explicitly, so it does not need the pointer. */
  async pointBack(repo: string, runId: string): Promise<void> {
    await this.pointWorktreeBack(await this.recordOf(repo, runId));
  }

  /** Removes the run's git dir and its record. The worktree's `.git` file names the shared clone's admin dir again first, so a person's git in that worktree
   *  never meets a pointer to a folder that is gone. */
  async remove(repo: string, runId: string): Promise<void> {
    const record = await this.load(this.recordFile(repo, runId));

    if (record !== null) {
      await this.pointWorktreeBack(record);
    }

    await rm(this.folderOf(repo, runId), { recursive: true, force: true });
    await rm(this.recordFile(repo, runId), { force: true });
  }

  private async make(folder: string, input: { objectsDir: string; branch: string; base: string; objectFormat: string | null }): Promise<void> {
    await mkdir(dirname(folder), { recursive: true });
    await run("git", ["init", "--bare", "--quiet", "--template=", folder], { cwd: tmpdir(), env: cleanEnv() });
    await mkdir(join(folder, "hooks"), { recursive: true });

    for (const [key, value] of [...RUN_REPO_CONFIG, ...(input.objectFormat ? [["extensions.objectformat", input.objectFormat] as [string, string]] : [])]) {
      await run("git", ["config", "--file", join(folder, "config"), key, value], { cwd: tmpdir(), env: cleanEnv() });
    }

    await mkdir(join(folder, "objects", "info"), { recursive: true });
    await writeFile(join(folder, "objects", "info", "alternates"), `${input.objectsDir}\n`, "utf8");
    await writeFile(join(folder, "HEAD"), `ref: refs/heads/${input.branch}\n`, "utf8");
    await mkdir(dirname(join(folder, "refs", "heads", input.branch)), { recursive: true });
    await writeFile(join(folder, "refs", "heads", input.branch), `${input.base}\n`, "utf8");
  }

  // The bundle names exactly the run's branch: the whole line is compared, so not a symbolic ref's target, an extra ref or a name with something after it.
  private async requireOneRef(record: RunRepoRecord, bundleFile: string): Promise<void> {
    const heads = (await this.git(["bundle", "list-heads", bundleFile], record.checkout)).split("\n").map((line) => line.trim()).filter((line) => line !== "");
    const expected = new RegExp(`^[0-9a-f]{40,64} ${escapeRegExp(`refs/heads/${record.branch}`)}$`);

    if (heads.length !== 1 || !expected.test(heads[0])) {
      throw new RunImportRefusedError(`The run's bundle must hold exactly refs/heads/${record.branch}; it holds ${heads.length === 0 ? "no ref" : `${heads.length} ref(s)`}.`);
    }
  }

  private async moveBranch(record: RunRepoRecord, holder: string): Promise<RunImportOutcome> {
    const tip = (await this.git(["rev-parse", "--verify", holder], record.checkout)).trim();

    if (tip === record.base) {
      return { tip: null, commits: 0 };
    }

    const commits = await this.requireDescendant(record, tip);

    await requireWithinLimits(join(record.checkout, ".git"), record.base, tip);
    await this.requireNoControlChanges(record, tip);

    // A branch already at the tip was moved by an earlier try that ended before the record was written.
    if ((await this.currentTip(record)) !== tip) {
      await this.git(["update-ref", `refs/heads/${record.branch}`, tip, record.base], record.checkout);
    }

    return { tip, commits };
  }

  private async requireDescendant(record: RunRepoRecord, tip: string): Promise<number> {
    await this.git(["merge-base", "--is-ancestor", record.base, tip], record.checkout).catch((error) => {
      throw refusedWhenGitSaidNo(error, `The run's branch does not descend from the commit it started at (${record.base.slice(0, 12)}): it is not taken`);
    });

    const commits = Number((await this.git(["rev-list", "--count", `${record.base}..${tip}`], record.checkout)).trim());

    if (!(commits <= MAX_IMPORTED_COMMITS)) {
      throw new RunImportRefusedError(`The run's branch has ${commits} new commits, over the ${MAX_IMPORTED_COMMITS} that are taken.`);
    }

    return commits;
  }

  // A later run that checks the branch out loads Claude's and Codex's settings, hooks and skills from it and runs them with the CLI's rights.
  private async requireNoControlChanges(record: RunRepoRecord, tip: string): Promise<void> {
    const found = await agentControlChanges(this.git, record.checkout, record.base, tip);

    if (found.length > 0) {
      const shown = found.slice(0, SHOWN_PATHS).join(", ");

      throw new RunImportRefusedError(`The run's commits add or change ${shown}${found.length > SHOWN_PATHS ? ` and ${found.length - SHOWN_PATHS} more` : ""}: agent control files or submodules its base does not have. The branch is not taken.`);
    }
  }

  private async currentTip(record: RunRepoRecord): Promise<string> {
    return (await this.git(["rev-parse", "--verify", `refs/heads/${record.branch}`], record.checkout)).trim();
  }

  // The runner's own view of the worktree (the shared clone's admin dir) now has the branch at the new tip: its index is made from that tip, so the
  // runner's next `git add` and `git status` do not see the run's files as changes of an older tree. The worktree's files are not read.
  private async refreshWorktreeIndex(record: RunRepoRecord): Promise<void> {
    if (!existsSync(record.worktree)) {
      return;
    }

    try {
      await this.git(["read-tree", "HEAD"], record.worktree);
    } catch (error) {
      console.warn(`the index of ${record.worktree} was not refreshed after the import of run ${record.runId}:`, error);
    }
  }

  private async pointWorktreeBack(record: RunRepoRecord): Promise<void> {
    if (!record.sharedAdmin || !existsSync(record.worktree)) {
      return;
    }

    try {
      await writeWorktreeText(record.worktree, ".git", `gitdir: ${record.sharedAdmin}\n`);
    } catch (error) {
      console.warn(`the .git file of ${record.worktree} was not pointed back at the shared clone after run ${record.runId}:`, error);
    }
  }

  private async recordOf(repo: string, runId: string): Promise<RunRepoRecord> {
    const record = await this.load(this.recordFile(repo, runId));

    if (record === null) {
      throw new Error(`No run repo is recorded for run ${runId} of ${repo}.`);
    }

    return record;
  }

  private async remember(record: RunRepoRecord): Promise<void> {
    await mkdir(join(this.root, RECORDS), { recursive: true });
    await writeFile(this.recordFile(record.repo, record.runId), JSON.stringify(record), "utf8");
  }

  private async load(file: string): Promise<RunRepoRecord | null> {
    try {
      return JSON.parse(await readFile(file, "utf8")) as RunRepoRecord;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") {
        return null;
      }

      throw error;
    }
  }

  private recordFile(repo: string, runId: string): string {
    return join(this.root, RECORDS, `${runId.replace(/[^\w.-]+/g, "_")}--${repo.replace(/[^\w.-]+/g, "_")}.json`);
  }
}

// `.promisor` files beside the shared clone's packs: a fetch from a filtered bundle would add one and make the clone a promisor of that bundle.
async function promisorMarkers(checkout: string): Promise<Set<string>> {
  const names = await readdir(join(checkout, ".git", "objects", "pack")).catch(() => [] as string[]);

  return new Set(names.filter((name) => name.endsWith(".promisor")));
}

async function removeNewPromisorMarkers(checkout: string, before: Set<string>): Promise<void> {
  const added = [...(await promisorMarkers(checkout))].filter((name) => !before.has(name));

  await Promise.all(added.map((name) => rm(join(checkout, ".git", "objects", "pack", name), { force: true })));
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function cleanEnv(): NodeJS.ProcessEnv {
  return { ...process.env, GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_GLOBAL: "/dev/null", GIT_TERMINAL_PROMPT: "0", GIT_NO_LAZY_FETCH: "1" };
}
