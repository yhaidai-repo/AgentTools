import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { RepoCache } from "./RepoCache";

const AUTHOR = ["-c", "user.name=t", "-c", "user.email=t@t"];

interface Setup {
  cache: RepoCache;
  person: string;
  fromPerson: (branch: string) => Promise<string | null>;
}

function git(args: string[], cwd?: string): string {
  return execFileSync("git", args, { cwd, stdio: "pipe" }).toString().trim();
}

function commitFile(cwd: string, file: string): string {
  writeFileSync(join(cwd, file), `${file}\n`);
  git(["add", "."], cwd);
  git([...AUTHOR, "commit", "--quiet", "-m", `add ${file}`], cwd);

  return git(["rev-parse", "HEAD"], cwd);
}

async function setUp(): Promise<Setup> {
  const root = mkdtempSync(join(tmpdir(), "repo-pc-"));
  const remote = join(root, "remote.git");
  const person = join(root, "person");

  git(["init", "--quiet", "--bare", "-b", "main", remote]);
  git(["clone", "--quiet", remote, person]);
  commitFile(person, "a.txt");
  git(["push", "--quiet", "origin", "HEAD:main"], person);

  const cache = new RepoCache({ root: join(root, "cache"), refreshMinutes: 30 });
  const repo = { name: "app", remoteUrl: remote, defaultBranch: "main" };

  await cache.acquire([repo]);

  return { cache, person, fromPerson: (branch) => cache.snapshots.fetchPcBranch(repo, join(person, ".git"), branch).catch(() => null) };
}

describe("GitRefReader reading a branch only a PC checkout has", () => {
  it("reads it through the hook, says it is not pushed, and keeps the checkout untouched", async () => {
    const setup = await setUp();

    git(["switch", "--quiet", "-c", "feature/pc"], setup.person);

    const tip = commitFile(setup.person, "pc.txt");
    const resolved = await setup.cache.refsWith({ pcBranch: async (_repo, branch) => setup.fromPerson(branch) }).resolve("app", "feature/pc");

    assert.equal(resolved.commit, tip);
    assert.equal(resolved.note, "PC checkout, not pushed");
    assert.equal(git(["status", "--porcelain"], setup.person), "");
  });

  it("fails without the hook, naming where it looked", async () => {
    const setup = await setUp();

    git(["switch", "--quiet", "-c", "feature/pc"], setup.person);
    commitFile(setup.person, "pc.txt");
    await assert.rejects(setup.cache.refs.resolve("app", "feature/pc"), /feature\/pc is not on the remote, in the clone or in the run's PC checkout/);
  });

  it("falls on to the remote when the checkout lacks the branch", async () => {
    const setup = await setUp();
    const remoteTip = git(["rev-parse", "main"], setup.person);
    const resolved = await setup.cache.refsWith({ pcBranch: async (_repo, branch) => setup.fromPerson(branch) }).resolve("app", "main");

    assert.equal(resolved.commit, remoteTip);
  });

  it("prefers a local branch of the clone over the PC checkout", async () => {
    const setup = await setUp();
    const clone = join(setup.cache.root, "app");
    const baseTip = git(["rev-parse", "HEAD"], clone);

    git(["branch", "feature/both", baseTip], clone);
    git(["switch", "--quiet", "-c", "feature/both"], setup.person);
    commitFile(setup.person, "pc.txt");

    const resolved = await setup.cache.refsWith({ pcBranch: async (_repo, branch) => setup.fromPerson(branch) }).resolve("app", "feature/both");

    assert.equal(resolved.commit, baseTip);
    assert.equal(resolved.note, "local, not pushed");
  });
});
