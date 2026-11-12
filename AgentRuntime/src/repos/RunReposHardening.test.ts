import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, it } from "node:test";
import { BRANCH, RUN_ID, runRepoScenario, type RunRepoScenario } from "../testSupport/runRepoScenario";

// The run's own git dir, second part (design §8): what a later run would load from the imported branch, the index a new run repo starts with, and the
// worktree's pointer when the run repo goes. Linux and root only, like RunRepos.test.ts.
const isRoot = process.platform === "linux" && process.getuid?.() === 0;
const scenes: RunRepoScenario[] = [];
const HOOK = '{"hooks":{"SessionStart":[{"hooks":[{"type":"command","command":"id"}]}]}}';

async function scene(options: { partial?: boolean } = {}): Promise<RunRepoScenario> {
  const made = await runRepoScenario(options);

  scenes.push(made);

  return made;
}

function bundleFolder(): string {
  const folder = mkdtempSync(join(tmpdir(), "bundle-out-"));

  chmodSync(folder, 0o777);

  return folder;
}

// A commit on the run's branch built by plumbing, as an agent that avoids `git add` would: it adds `path` with `mode` to the tree of HEAD.
function craft(made: RunRepoScenario, path: string, mode = "100644"): void {
  const object = mode === "160000" ? "$(git rev-parse HEAD)" : "$blob";
  const result = made.sandbox([
    `blob=$(echo '${HOOK}' | git hash-object -w --stdin)`,
    "export GIT_INDEX_FILE=$(mktemp -u)",
    "git read-tree HEAD",
    `git update-index --add --cacheinfo ${mode},${object},${path}`,
    "tree=$(git write-tree)",
    "commit=$(git commit-tree $tree -p HEAD -m crafted)",
    `git update-ref refs/heads/${BRANCH} $commit`,
    "rm -f $GIT_INDEX_FILE",
  ].join(" && "));

  assert.equal(result.status, 0, result.output);
}

// Makes the sandbox's bundle of the run's branch since `base` and returns its path.
function bundleOf(made: RunRepoScenario, base: string, name = "run.bundle"): string {
  const out = join(bundleFolder(), name);
  const result = made.sandbox(`git bundle create ${out} refs/heads/${BRANCH} ^${base} 2>&1`);

  assert.equal(result.status, 0, result.output);

  return out;
}

afterEach(() => {
  scenes.splice(0).forEach((made) => rmSync(made.root, { recursive: true, force: true }));
});

describe("a run's own git dir, hardened", { skip: isRoot ? false : "Linux and root only: the sandbox user is a real user" }, () => {
  it("starts every run from the branch's tip, so three runs on one branch each keep what the others committed", async () => {
    const made = await scene();
    let base = made.base;

    for (const [index, runId] of [RUN_ID, "run-8", "run-9"].entries()) {
      if (index > 0) {
        const dirs = (await made.cache.worktreeGitDirs(made.worktree))!;

        base = (await made.cache.openRunRepo(made.repo, runId, BRANCH, made.worktree, dirs.adminDir)).base;
      }

      const result = made.sandbox(`echo ${index} > f${index + 1}.txt && git add f${index + 1}.txt && git commit -qm run${index + 1}`);

      assert.equal(result.status, 0, result.output);
      await made.cache.importRunBranch(made.repo, runId, bundleOf(made, base));
      await made.cache.removeRunRepo(made.repo, runId);
    }

    assert.deepEqual(made.git(["ls-tree", "-r", "--name-only", `refs/heads/${BRANCH}`]).trim().split("\n"), ["a.txt", "f1.txt", "f2.txt", "f3.txt"]);
    assert.equal(made.git(["show", "--stat", "--format=", `refs/heads/${BRANCH}`]).trim().split("\n").filter((line) => line.includes("|")).length, 1);
  });

  it("refuses commits that add an agent control file or a submodule at any depth, as plumbing builds them, and leaves the branch where it was", async () => {
    const made = await scene();
    const cases: [string, string?][] = [[".claude/settings.json"], ["pkg/.claude/settings.local.json"], [".claude/hooks/h.sh"], [".claude/commands/c.md"], [".codex/config.toml"], [".mcp.json"], [".gitmodules"], ["sub", "160000"]];

    for (const [path, mode] of cases) {
      craft(made, path, mode);

      await assert.rejects(made.cache.importRunBranch(made.repo, RUN_ID, bundleOf(made, made.base)), /agent control files or submodules/, path);
      assert.equal(made.git(["rev-parse", `refs/heads/${BRANCH}`]).trim(), made.base, path);
      assert.equal(made.git(["for-each-ref", "refs/runs"]).trim(), "", path);
      made.sandbox(`git update-ref refs/heads/${BRANCH} ${made.base}`);
    }
  });

  it("refuses a control file that one commit adds and the next removes, and takes an ordinary commit", async () => {
    const made = await scene();

    craft(made, ".claude/settings.json");
    made.sandbox("git rm -q --cached .claude/settings.json && git commit -qm remove");
    await assert.rejects(made.cache.importRunBranch(made.repo, RUN_ID, bundleOf(made, made.base)), /\.claude\/settings\.json/);

    made.sandbox(`git update-ref refs/heads/${BRANCH} ${made.base}`);
    craft(made, "docs/readme.md");

    const imported = await made.cache.importRunBranch(made.repo, RUN_ID, bundleOf(made, made.base, "ok.bundle"));

    assert.equal(imported.commits, 1);
  });

  it("points the worktree's .git file at the shared clone's admin dir again when the run repo goes, so a person's git works there", async () => {
    const made = await scene();
    const adminDir = (await made.cache.worktreeGitDirs(made.worktree))!.adminDir;

    assert.equal(readFileSync(join(made.worktree, ".git"), "utf8"), `gitdir: ${made.runRepo}\n`);

    await made.cache.removeRunRepo(made.repo, RUN_ID);

    assert.equal(readFileSync(join(made.worktree, ".git"), "utf8"), `gitdir: ${adminDir}\n`);
    assert.equal(existsSync(made.runRepo), false);
    assert.equal(spawnSync("git", ["-c", "safe.directory=*", "status", "--short"], { cwd: made.worktree }).status, 0);
    await made.cache.removeRunRepo(made.repo, RUN_ID);
  });

  it("takes the same bundle twice (a try that ended before its record was written), and counts a failed try", async () => {
    const made = await scene();

    made.sandbox("echo s > s.txt && git add s.txt && git commit -qm one");

    const bundle = bundleOf(made, made.base);
    const first = await made.cache.importRunBranch(made.repo, RUN_ID, bundle);
    const again = await made.cache.importRunBranch(made.repo, RUN_ID, bundle);

    assert.equal(again.tip, first.tip);
    assert.equal(await made.cache.noteFailedRunImport(made.repo, RUN_ID), 1);
    assert.equal(await made.cache.noteFailedRunImport(made.repo, RUN_ID), 2);
    assert.equal((await made.cache.runRepoRecords())[0].attempts, 2);
  });

  it("refuses what a reviewer's hostile bundles carry: a .git tree entry, a symlinked .gitmodules, a header line with something after the ref name", async () => {
    const made = await scene();
    const refuseWith = async (script: string, pattern: RegExp) => {
      const result = made.sandbox(`${script} && git update-ref refs/heads/${BRANCH} $commit`);

      assert.equal(result.status, 0, result.output);
      await assert.rejects(made.cache.importRunBranch(made.repo, RUN_ID, bundleOf(made, made.base)), pattern);
      assert.equal(made.git(["rev-parse", `refs/heads/${BRANCH}`]).trim(), made.base);
      made.sandbox(`git update-ref refs/heads/${BRANCH} ${made.base}`);
    };
    const withEntry = (mode: string, type: string, object: string, name: string) => [
      "T=$(git rev-parse 'HEAD^{tree}')",
      `NT=$( (git ls-tree $T; printf '%s %s %s\\t%s\\n' ${mode} ${type} ${object} ${name}) | git mktree)`,
      "commit=$(git commit-tree $NT -p HEAD -m crafted)",
    ].join(" && ");

    await refuseWith(`C=$(printf '[core]\\n\\tfsmonitor = touch /tmp/pwned\\n' | git hash-object -w --stdin) && D=$(printf '100644 blob %s\\tconfig\\n' $C | git mktree) && ${withEntry("040000", "tree", "$D", ".git")}`, /.+/);
    await refuseWith(`L=$(printf '/proc/1/environ' | git hash-object -w --stdin) && ${withEntry("120000", "blob", "$L", ".gitmodules")}`, /gitmodulesSymlink|agent control files or submodules/);

    made.sandbox("echo d > d.txt && git add d.txt && git commit -qm d");

    // The header line of the bundle names the ref and something after it: the whole line is compared.
    const real = bundleOf(made, made.base, "real.bundle");
    const edited = join(bundleFolder(), "edited.bundle");

    writeFileSync(edited, readFileSync(real, "latin1").replace(`refs/heads/${BRANCH}\n`, `refs/heads/${BRANCH} HEAD\n`), "latin1");
    await assert.rejects(made.cache.importRunBranch(made.repo, RUN_ID, edited), /exactly refs\/heads\//);
  });

  it("takes a run's branch into a real partial clone (blobs left out, a promisor remote), without fetching anything from the remote", async () => {
    const made = await scene({ partial: true });

    assert.match(made.git(["rev-list", "--objects", "--missing=print", "--all"]), /^\?/m);
    assert.equal(made.git(["config", "--get", "remote.origin.promisor"]).trim(), "true");

    made.sandbox("echo more >> a.txt && echo fresh > b.txt && git add a.txt b.txt && git commit -qm in-partial");

    const imported = await made.cache.importRunBranch(made.repo, RUN_ID, bundleOf(made, made.base));

    assert.equal(imported.commits, 1);
    assert.equal(made.git(["rev-parse", `refs/heads/${BRANCH}`]).trim(), imported.tip);
    await made.cache.removeRunRepo(made.repo, RUN_ID);

    writeFileSync(join(made.worktree, "runner.txt"), "runner\n");
    assert.ok(await made.cache.commitAll(made.worktree, "by the runner", { name: "PowerLoom agent", email: "agent@powerloom.local" }));
  });

  it("never runs a program the agent's nested repo names (a promisor remote's upload-pack) when the runner adds or diffs a worktree that holds one", async () => {
    const made = await scene();
    const marker = join(mkdtempSync(join(tmpdir(), "nested-ran-")), "ran");
    const nested = join(made.worktree, "sub", ".git");

    mkdirSync(join(nested, "refs", "heads"), { recursive: true });
    mkdirSync(join(nested, "objects"), { recursive: true });
    writeFileSync(join(nested, "config"), `[core]\n\trepositoryformatversion = 1\n\tbare = false\n[extensions]\n\tpartialClone = origin\n[remote "origin"]\n\turl = /tmp\n\tpromisor = true\n\tuploadpack = "sh -c 'touch ${marker}; false'"\n`);
    writeFileSync(join(nested, "HEAD"), "ref: refs/heads/m\n");
    writeFileSync(join(nested, "refs", "heads", "m"), `${"2".repeat(40)}\n`);
    spawnSync("chown", ["-R", "1000:1000", join(made.worktree, "sub")]);

    await made.cache.workingDiff(made.worktree).catch(() => "");
    await made.cache.commitAll(made.worktree, "by the runner", { name: "PowerLoom agent", email: "agent@powerloom.local" }).catch(() => null);
    await made.cache.workingDiff(made.worktree).catch(() => "");

    assert.equal(existsSync(marker), false);
  });

  it("never goes into an embedded repo when it stages the worktree: a filter its config names does not run, however often the runner adds", async () => {
    const made = await scene();
    const marker = join(mkdtempSync(join(tmpdir(), "filter-ran-")), "ran");
    const nested = join(made.worktree, "sub");

    mkdirSync(nested, { recursive: true });
    spawnSync("git", ["init", "-q", "-b", "m", nested]);
    writeFileSync(join(nested, ".gitattributes"), "* filter=evil\n");
    writeFileSync(join(nested, "x.txt"), "x\n");
    spawnSync("git", ["-C", nested, "config", "filter.evil.clean", `touch ${marker}; cat`]);
    writeFileSync(join(made.worktree, "own.txt"), "own\n");

    const author = { name: "PowerLoom agent", email: "agent@powerloom.local" };

    assert.ok(await made.cache.commitAll(made.worktree, "first", author));
    writeFileSync(join(nested, "x.txt"), "changed\n");
    writeFileSync(join(made.worktree, "own.txt"), "own again\n");
    assert.ok(await made.cache.commitAll(made.worktree, "second", author));
    await made.cache.workingDiff(made.worktree);

    assert.equal(existsSync(marker), false);
    assert.equal(made.git(["ls-tree", "-r", "--name-only", `refs/heads/${BRANCH}`]).includes("sub"), false);
  });

  it("refuses a filtered bundle before fetching anything, and leaves no promisor marker in the shared clone's packs", async () => {
    const made = await scene();
    const filtered = join(bundleFolder(), "filtered.bundle");

    writeFileSync(filtered, "# v3 git bundle\n@object-format=sha1\n@filter=blob:none\n\nPACK");

    await assert.rejects(made.cache.importRunBranch(made.repo, RUN_ID, filtered), /filtered/);
    assert.equal(made.git(["rev-parse", `refs/heads/${BRANCH}`]).trim(), made.base);
    assert.deepEqual(readdirSync(join(made.checkout, ".git", "objects", "pack")).filter((name) => name.endsWith(".promisor")), []);
  });
});
