import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { AGENT_DEFAULTS } from "../agentDefaults";
import { INTEGRATIONS } from "../agentIntegrationSpecs";
import { readBranchSource } from "./branchSource";
import { containerGitDir } from "./gitdirPath";
import { locatePcCheckout } from "./locatePcCheckout";
import { pcCheckoutRefusal } from "./pcBranchReader";
import { pcFixture, type PcFixture } from "./pcCheckoutFixture";
import { READ_PC_CHECKOUTS_INTEGRATION } from "./readPcCheckoutsGrant";

const REPOS = { hostRoot: "D:/Projects", mount: "/repos" };

function request(fixture: PcFixture, branch: string, pcCheckout: string | null) {
  return { repo: fixture.repo, branch, pcCheckout, owner: "run:1" };
}

async function runnerCopy(fixture: PcFixture, branch: string) {
  return fixture.cache.refs.resolve(fixture.repo.name, branch).catch(() => null);
}

describe("containerGitDir", () => {
  it("translates a worktree's Windows gitdir through the repos mount", () => {
    assert.equal(containerGitDir("gitdir: D:/Projects/App/.git/worktrees/feature-x\n", "/repos/App/.claude/worktrees/feature-x", REPOS), "/repos/App/.git/worktrees/feature-x");
    assert.equal(containerGitDir("gitdir: d:\\Projects\\App\\.git\\worktrees\\x\r\n", "/repos/App/wt", REPOS), "/repos/App/.git/worktrees/x");
  });

  it("refuses a gitdir outside the PC's repos folder, and a file that names none", () => {
    assert.equal(containerGitDir("gitdir: C:/Users/me/App/.git/worktrees/x", "/repos/App/wt", REPOS), null);
    assert.equal(containerGitDir("gitdir: D:/Projects/../Secrets/.git", "/repos/App/wt", REPOS), null);
    assert.equal(containerGitDir("not a git file", "/repos/App/wt", REPOS), null);
  });
});

describe("locatePcCheckout", () => {
  it("follows a worktree's .git file to its admin dir and the main checkout's git dir, and reads its branch", async () => {
    const fixture = await pcFixture();
    const worktree = join(fixture.person, ".claude", "worktrees", "feature-pc");

    fixture.git(["worktree", "add", "--quiet", "-b", "feature/pc", worktree], fixture.person);

    const located = await locatePcCheckout(worktree, fixture.host);

    assert.equal(located.problem, null);
    assert.equal(located.checkout?.branch, "feature/pc");
    assert.equal(located.checkout?.commonDir, join(fixture.person, ".git"));
    assert.equal(located.checkout?.excludesFile, join(fixture.person, ".git", "info", "exclude"));
  });

  it("translates the Windows path a worktree's .git file holds when the repos folder is mounted elsewhere", async () => {
    const fixture = await pcFixture();
    const mount = join(fixture.root, "repos");
    const admin = join(mount, "app", ".git", "worktrees", "wt");

    mkdirSync(admin, { recursive: true });
    mkdirSync(join(mount, "wt"));
    writeFileSync(join(admin, "HEAD"), "ref: refs/heads/feature/7\n");
    writeFileSync(join(admin, "commondir"), "../..\n");
    writeFileSync(join(mount, "wt", ".git"), "gitdir: D:\\Projects\\app\\.git\\worktrees\\wt\r\n");

    const located = await locatePcCheckout("D:\\Projects\\wt", { folder: { hostRoot: "D:/Projects", mount }, userGitConfig: null });

    assert.equal(located.problem, null);
    assert.equal(located.checkout?.branch, "feature/7");
    assert.equal(located.checkout?.commonDir, join(mount, "app", ".git"));
  });

  it("refuses a checkout outside the repos folder, and any checkout while the runner has no REPOS_HOST_ROOT", async () => {
    const fixture = await pcFixture();

    assert.match((await locatePcCheckout("C:\\Users\\me\\App", fixture.host)).problem ?? "", /outside the PC's repos folder .*not supported/);
    assert.match((await locatePcCheckout(fixture.person, null)).problem ?? "", /REPOS_HOST_ROOT is not set/);
  });
});

describe("readBranchSource: the newer by ancestry", () => {
  it("reads the PC checkout when PowerLoom has no copy, with its uncommitted edits and without secrets or ignored files", async () => {
    const fixture = await pcFixture();

    fixture.git(["checkout", "--quiet", "-b", "feature/pc"], fixture.person);

    const head = fixture.commit(fixture.person, { "pc.txt": "pc\n" });

    fixture.write(fixture.person, { "a.txt": "edited\n", ".env": "TOKEN=abcdefghijklmnop\n", "build/out.js": "x\n" });

    const source = await readBranchSource(fixture.deps, request(fixture, "feature/pc", fixture.person), await runnerCopy(fixture, "feature/pc"));
    const files = fixture.git(["ls-tree", "-r", "--name-only", source!.commit], join(fixture.cache.root, "app")).split("\n");

    assert.equal(source?.kind, "pc");
    assert.notEqual(source?.commit, head);
    assert.deepEqual(files.sort(), [".gitignore", "a.txt", "pc.txt"]);
    assert.match(source!.notes.join("\n"), /read from the PC checkout .*uncommitted edits.*left out because they look like secrets .*\.env/s);
  });

  it("reads the PC checkout when its commits include PowerLoom's, and PowerLoom's copy when the PC is behind", async () => {
    const fixture = await pcFixture();
    const runner = await fixture.runnerBranch("feature/7", { "r.txt": "runner\n" });

    fixture.git(["fetch", "--quiet", join(fixture.cache.root, "app"), `feature/7:feature/7`], fixture.person);
    fixture.git(["checkout", "--quiet", "feature/7"], fixture.person);

    const behind = await readBranchSource(fixture.deps, request(fixture, "feature/7", fixture.person), await runnerCopy(fixture, "feature/7"));
    const ahead = fixture.commit(fixture.person, { "pc.txt": "pc\n" });
    const newer = await readBranchSource(fixture.deps, request(fixture, "feature/7", fixture.person), await runnerCopy(fixture, "feature/7"));

    assert.deepEqual([behind?.kind, behind?.commit], ["pc", runner.head]);
    assert.deepEqual([newer?.kind, newer?.commit], ["pc", ahead]);

    fixture.git(["reset", "--quiet", "--hard", "HEAD~2"], fixture.person);

    const older = await readBranchSource(fixture.deps, request(fixture, "feature/7", fixture.person), await runnerCopy(fixture, "feature/7"));

    assert.deepEqual([older?.kind, older?.commit], ["runner", runner.head]);
    assert.match(older!.notes.join("\n"), /is behind PowerLoom's copy of feature\/7/);
  });

  it("reads PowerLoom's copy with a warning when the two diverged", async () => {
    const fixture = await pcFixture();
    const runner = await fixture.runnerBranch("feature/7", { "r.txt": "runner\n" });

    fixture.git(["checkout", "--quiet", "-b", "feature/7"], fixture.person);
    fixture.commit(fixture.person, { "pc.txt": "pc\n" });

    const source = await readBranchSource(fixture.deps, request(fixture, "feature/7", fixture.person), await runnerCopy(fixture, "feature/7"));

    assert.deepEqual([source?.kind, source?.commit], ["runner", runner.head]);
    assert.match(source!.notes.join("\n"), /Warning: .* have diverged/);
  });

  it("leaves out a PC checkout on another branch, or of another repo, and says why", async () => {
    const fixture = await pcFixture();
    const other = join(fixture.root, "repos", "other");

    await fixture.runnerBranch("feature/7", { "r.txt": "runner\n" });
    fixture.git(["init", "--quiet", "-b", "feature/7", other]);
    fixture.commit(other, { "o.txt": "other repo\n" });

    const onMain = await readBranchSource(fixture.deps, request(fixture, "feature/7", fixture.person), await runnerCopy(fixture, "feature/7"));
    const foreign = await readBranchSource(fixture.deps, request(fixture, "feature/7", other), await runnerCopy(fixture, "feature/7"));

    assert.equal(onMain?.kind, "runner");
    assert.match(onMain!.notes.join("\n"), /is on main, not feature\/7; it is not read/);
    assert.equal(foreign?.kind, "runner");
    assert.match(foreign!.notes.join("\n"), /shares no history with this repo/);
  });
});

describe("readBranchSource: PowerLoom's own worktree", () => {
  it("reads its uncommitted edits as a snapshot under the worktree's lease and frees the lease", async () => {
    const fixture = await pcFixture();
    const runner = await fixture.runnerBranch("feature/7", { "r.txt": "runner\n" });

    fixture.write(runner.path, { "r.txt": "edited by the run\n" });

    const source = await readBranchSource(fixture.deps, request(fixture, "feature/7", null), await runnerCopy(fixture, "feature/7"));
    const again = await readBranchSource(fixture.deps, request(fixture, "feature/7", null), await runnerCopy(fixture, "feature/7"));

    assert.equal(source?.kind, "runner");
    assert.notEqual(source?.commit, runner.head);
    assert.equal(again?.commit, source?.commit);
    assert.equal(fixture.leases.holder(runner.path), null);
    assert.equal(fixture.git(["rev-parse", "HEAD"], runner.path), runner.head);
  });

  it("leaves the edits out while a run holds the worktree", async () => {
    const fixture = await pcFixture();
    const runner = await fixture.runnerBranch("feature/7", { "r.txt": "runner\n" });

    fixture.write(runner.path, { "r.txt": "edited by the run\n" });
    await fixture.leases.acquire({ path: runner.path, repo: "app", branch: "feature/7" }, "42");

    const source = await readBranchSource(fixture.deps, request(fixture, "feature/7", null), await runnerCopy(fixture, "feature/7"));

    assert.equal(source?.commit, runner.head);
    assert.match(source!.notes.join("\n"), /not read: Branch feature\/7 of app is in use by run 42/);
    assert.equal(fixture.leases.holder(runner.path), "42");
  });
});

describe("Read PC checkouts grant", () => {
  const betterReview = () => structuredClone(AGENT_DEFAULTS.find((agent) => agent.id === "better-review")!);

  it("is offered in Config and off for Better Review and Autotest until ticked", () => {
    const autotest = AGENT_DEFAULTS.find((agent) => agent.id === "autotest")!;

    assert.ok(INTEGRATIONS.some((spec) => spec.key === READ_PC_CHECKOUTS_INTEGRATION && /read-only/.test(spec.description)));
    assert.equal(betterReview().capabilities.integrations?.[READ_PC_CHECKOUTS_INTEGRATION], false);
    assert.equal(autotest.capabilities.integrations?.[READ_PC_CHECKOUTS_INTEGRATION], false);
  });

  it("refuses a task that names a PC checkout while it is off, with what to tick", () => {
    const off = betterReview();
    const on = betterReview();
    const task = { data: { pcCheckout: "D:\\Projects\\App" } } as never;

    on.capabilities.integrations = { ...on.capabilities.integrations, [READ_PC_CHECKOUTS_INTEGRATION]: true };

    assert.match(pcCheckoutRefusal({ agent: off }, task, "review") ?? "", /names a checkout on this PC \(D:\\Projects\\App\).*tick 'Read PC checkouts' in its Config/);
    assert.equal(pcCheckoutRefusal({ agent: on }, task, "review"), null);
    assert.equal(pcCheckoutRefusal({ agent: off }, { data: {} } as never, "review"), null);
  });
});
