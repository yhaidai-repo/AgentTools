import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { agentFilesOnBranch } from "./agentFilesAdded";
import { agentFilesRefusal, agentWorkingPathsIn, isAgentWorkingPath } from "./agentWorkingFiles";
import { CommitRefusedError } from "./CommitRefusedError";
import { excludeAgentFiles } from "./excludeAgentFiles";
import { RepoCache } from "./RepoCache";

const author = { name: "PowerLoom agent", email: "agent@powerloom.local" };

function run(cwd: string, ...args: string[]): string {
  return execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", ...args], { cwd, stdio: "pipe" }).toString();
}

function write(root: string, path: string, content: string): void {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), content);
}

// A bare "remote" with a source file and a tracked `.claude/CLAUDE.md` on main.
function remoteWithClaudeNotes(): { remote: string; root: string } {
  const root = mkdtempSync(join(tmpdir(), "agent-files-"));
  const remote = join(root, "remote.git");
  const seed = join(root, "seed");

  run(root, "init", "--quiet", "--bare", "-b", "main", remote);
  run(root, "clone", "--quiet", remote, seed);
  write(seed, "src/a.ts", "one\n");
  write(seed, ".claude/CLAUDE.md", "notes\n");
  run(seed, "add", ".");
  run(seed, "commit", "--quiet", "-m", "base");
  run(seed, "push", "--quiet", "origin", "HEAD:main");

  return { remote, root };
}

describe("agent working files", () => {
  it("are the run's folders at the root and the control files anywhere, in any spelling of the path", () => {
    for (const path of [".planning/STATE.md", ".claude/CLAUDE.md", ".claude/settings.local.json", ".codex/config.toml", ".powerloom/scratch.txt", ".PLANNING/x", ".planning\\x", "./.claude/x", "packages/app/.claude/settings.json", ".git/config", ".mcp.json"]) {
      assert.equal(isAgentWorkingPath(path), true, path);
    }

    for (const path of ["src/a.ts", "docs/.planning-notes.md", "packages/app/.claude-plugin/x", ".github/workflows/ci.yml", ".gitignore"]) {
      assert.equal(isAgentWorkingPath(path), false, path);
    }
  });

  it("give a readable refusal that names them and says what to do, and none for a clean commit", () => {
    assert.equal(agentFilesRefusal(["src/a.ts", "docs/b.md"]), null);
    assert.deepEqual(agentWorkingPathsIn(["src/a.ts", ".planning/STATE.md"]), [".planning/STATE.md"]);
    assert.match(agentFilesRefusal([".planning/STATE.md"]) ?? "", /^The commit was refused: \.planning\/STATE\.md is an agent working file/);
    assert.match(agentFilesRefusal([".planning/a", ".claude/b"]) ?? "", /\.planning\/a, \.claude\/b are agent working files/);
    assert.match(agentFilesRefusal(Array.from({ length: 12 }, (_, index) => `.planning/${index}`)) ?? "", /and 4 more/);
  });
});

describe("excludeAgentFiles", () => {
  it("hides the run's folders from git in every worktree of the clone, keeps the rest of the file and changes nothing twice", async () => {
    const { remote, root } = remoteWithClaudeNotes();
    const clone = join(root, "clone");
    const work = join(root, "work");

    run(root, "clone", "--quiet", remote, clone);
    write(clone, ".git/info/exclude", "# own\n*.log");
    await excludeAgentFiles(join(clone, ".git"));
    const once = readFileSync(join(clone, ".git", "info", "exclude"), "utf8");

    await excludeAgentFiles(join(clone, ".git"));
    run(clone, "worktree", "add", "--quiet", "-b", "feature/x", work);
    write(work, ".planning/STATE.md", "state\n");
    write(work, ".claude/settings.local.json", "{}\n");
    write(work, "src/b.ts", "new\n");

    assert.equal(readFileSync(join(clone, ".git", "info", "exclude"), "utf8"), once);
    assert.match(once, /^# own\n\*\.log\n# powerloom: the run's working files/);
    assert.equal(run(work, "status", "--porcelain").trim(), "?? src/b.ts");
  });
});

describe("RepoCache.commitAll", () => {
  it("commits the change and leaves the run's untracked working files out of it", async () => {
    const { remote, root } = remoteWithClaudeNotes();
    const cache = new RepoCache({ root: join(root, "cache"), refreshMinutes: 30 });
    const repo = { name: "app", remoteUrl: remote, defaultBranch: "main" };
    const work = join(root, "work");

    await cache.acquire([repo]);
    await cache.checkoutNewBranch(repo, "main", "powerloom/at-1-001", work);
    write(work, ".planning/STATE.md", "state\n");
    write(work, ".claude/settings.local.json", "{}\n");
    write(work, "src/b.ts", "new\n");
    const commit = await cache.commitAll(work, "Add b", author);
    const files = run(work, "show", "--name-only", "--format=", "HEAD").trim();

    assert.ok(commit);
    assert.equal(files, "src/b.ts");
    assert.equal(existsSync(join(work, ".planning", "STATE.md")), true, "the files stay on disk");
  });

  it("refuses to commit a working file added by force, commits nothing, and lets a tracked .claude file change", async () => {
    const { remote, root } = remoteWithClaudeNotes();
    const cache = new RepoCache({ root: join(root, "cache"), refreshMinutes: 30 });
    const repo = { name: "app", remoteUrl: remote, defaultBranch: "main" };
    const work = join(root, "work");

    await cache.acquire([repo]);
    const base = await cache.checkoutNewBranch(repo, "main", "powerloom/at-1-002", work);
    write(work, "src/b.ts", "new\n");
    write(work, ".planning/STATE.md", "state\n");
    run(work, "add", "-f", ".planning/STATE.md");

    await assert.rejects(cache.commitAll(work, "Add b", author), (error: unknown) => error instanceof CommitRefusedError && /\.planning\/STATE\.md is an agent working file/.test(error.message) && !/src\/b\.ts/.test(error.message));
    assert.equal(run(work, "rev-parse", "HEAD").trim(), base);

    run(work, "reset", "--quiet", "--", ".planning/STATE.md");
    write(work, ".claude/CLAUDE.md", "changed\n");

    assert.ok(await cache.commitAll(work, "Add b and the notes", author));
  });

  it("refuses to push a branch whose commits added working files, however they were committed, and pushes a clean one", async () => {
    const { remote, root } = remoteWithClaudeNotes();
    const cache = new RepoCache({ root: join(root, "cache"), refreshMinutes: 30 });
    const repo = { name: "app", remoteUrl: remote, defaultBranch: "main" };
    const work = join(root, "work");

    await cache.acquire([repo]);
    await cache.checkoutNewBranch(repo, "main", "powerloom/at-1-003", work);
    write(work, ".planning/STATE.md", "state\n");
    write(work, "src/b.ts", "new\n");
    run(work, "add", "-f", ".planning/STATE.md", "src/b.ts");
    run(work, "commit", "--quiet", "-m", "by hand");

    await assert.rejects(cache.pushBranch(work, "powerloom/at-1-003", "main"), (error: unknown) => error instanceof CommitRefusedError && /commits add \.planning\/STATE\.md/.test(error.message));
    assert.equal(run(root, "--git-dir", remote, "branch", "--list", "powerloom/at-1-003").trim(), "");

    run(work, "rm", "--cached", "--quiet", ".planning/STATE.md");
    run(work, "commit", "--quiet", "--amend", "--no-edit");
    await cache.pushBranch(work, "powerloom/at-1-003", "main");

    assert.match(run(root, "--git-dir", remote, "branch", "--list", "powerloom/at-1-003"), /powerloom\/at-1-003/);
  });

  it("refuses a branch that added a working file in one commit and removed it in the next, and not one that only re-adds a file the base has", async () => {
    const { remote, root } = remoteWithClaudeNotes();
    const cache = new RepoCache({ root: join(root, "cache"), refreshMinutes: 30 });
    const repo = { name: "app", remoteUrl: remote, defaultBranch: "main" };
    const work = join(root, "work");

    await cache.acquire([repo]);
    await cache.checkoutNewBranch(repo, "main", "powerloom/at-1-004", work);
    write(work, ".planning/STATE.md", "state\n");
    run(work, "add", "-f", ".planning/STATE.md");
    run(work, "commit", "--quiet", "-m", "adds the state");
    run(work, "rm", "--quiet", ".planning/STATE.md");
    run(work, "commit", "--quiet", "-m", "removes it again");

    assert.deepEqual(await agentFilesOnBranch(work, "origin/main"), [".planning/STATE.md"]);
    await assert.rejects(cache.pushBranch(work, "powerloom/at-1-004", "main"), (error: unknown) => error instanceof CommitRefusedError && /commits add \.planning\/STATE\.md/.test(error.message));

    await cache.checkoutNewBranch(repo, "main", "powerloom/at-1-005", join(root, "work2"));
    run(join(root, "work2"), "rm", "--quiet", ".claude/CLAUDE.md");
    run(join(root, "work2"), "commit", "--quiet", "-m", "removes the notes");
    write(join(root, "work2"), ".claude/CLAUDE.md", "notes\n");
    run(join(root, "work2"), "add", "-f", ".claude/CLAUDE.md");
    run(join(root, "work2"), "commit", "--quiet", "-m", "puts them back");

    assert.deepEqual(await agentFilesOnBranch(join(root, "work2"), "origin/main"), []);
  });
});
