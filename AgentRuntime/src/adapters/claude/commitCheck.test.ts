import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, before, beforeEach, describe, it } from "node:test";
import type { ToolPolicyDecision } from "../../models/ToolPolicyDecision";
import { workspaceGuard } from "./workspaceGuard";

// A real repo with a tracked source file and a tracked `.claude/CLAUDE.md`, as a repo that keeps Claude notes has.
let folder = "";

function git(...args: string[]): void {
  execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", "-c", "core.autocrlf=false", ...args], { cwd: folder, stdio: "pipe" });
}

function write(path: string, content: string): void {
  mkdirSync(dirname(join(folder, path)), { recursive: true });
  writeFileSync(join(folder, path), content);
}

function decide(command: string): Promise<ToolPolicyDecision> {
  return Promise.resolve(workspaceGuard(folder)({ callId: "1", name: "Bash", input: { command }, taskId: null, agentType: null }));
}

function reasonOf(decision: ToolPolicyDecision): string {
  return decision.allow ? "" : decision.reason;
}

describe("the worktree shell's commit check", () => {
  before(() => {
    folder = mkdtempSync(join(tmpdir(), "commit-check-"));
    git("init", "--quiet", "-b", "main");
    write("src/a.ts", "one\n");
    write(".claude/CLAUDE.md", "notes\n");
    git("add", ".");
    git("commit", "--quiet", "-m", "base");
  });

  beforeEach(() => {
    git("reset", "--quiet", "--hard", "HEAD");
    git("clean", "--quiet", "-fd");
  });

  after(() => rmSync(folder, { recursive: true, force: true }));

  it("lets a commit of source files through", async () => {
    write("src/a.ts", "two\n");
    git("add", "src/a.ts");

    assert.deepEqual(await decide('git commit -m "Change a"'), { allow: true });
  });

  it("refuses a commit that adds a working file, naming it and saying what to do", async () => {
    write(".planning/STATE.md", "state\n");
    write("src/a.ts", "two\n");
    git("add", "-f", ".planning/STATE.md", "src/a.ts");

    const decision = await decide('git commit -m "Change a"');

    assert.equal(decision.allow, false);
    assert.match(reasonOf(decision), /\.planning\/STATE\.md is an agent working file/);
    assert.match(reasonOf(decision), /git restore --staged <path>/);
    assert.doesNotMatch(reasonOf(decision), /src\/a\.ts/);
  });

  it("sees the new files a broad add in the same command would carry, and lets a tracked file through", async () => {
    write(".claude/extra.md", "new\n");
    write(".claude/CLAUDE.md", "changed\n");
    write("src/a.ts", "two\n");

    assert.match(reasonOf(await decide('git add -A && git commit -m "all"')), /\.claude\/extra\.md/);
    assert.match(reasonOf(await decide('git add . && git commit -m "all"')), /\.claude\/extra\.md/);
    assert.doesNotMatch(reasonOf(await decide('git add -A && git commit -m "all"')), /CLAUDE\.md/);
    assert.deepEqual(await decide('git commit -a -m "all"'), { allow: true });
  });

  it("lets a change to a tracked .claude file through, as the repo keeps it", async () => {
    write(".claude/CLAUDE.md", "changed\n");
    git("add", ".claude/CLAUDE.md");

    assert.deepEqual(await decide('git commit -m "notes"'), { allow: true });
    assert.deepEqual(await decide('git commit -m "notes" .claude/CLAUDE.md'), { allow: true });
  });

  it("lets a commit of the named source files through while a working file is changed beside them", async () => {
    write(".claude/CLAUDE.md", "changed\n");
    write("src/a.ts", "two\n");

    assert.deepEqual(await decide('git add src/a.ts && git commit -m "Change a"'), { allow: true });
    assert.deepEqual(await decide('git commit -m "Change a" src/a.ts'), { allow: true });
  });

  it("refuses a commit that names a new working file, however the path is spelled", async () => {
    write(".planning/x", "state\n");

    const absolute = join(folder, ".planning", "x").replace(/\\/g, "/");
    const commands = ['git add -f .planning/x && git commit -m "x"', 'git add -f ".planning/x" && git commit -m "x"', "git add -f '.planning/x' && git commit -m x", 'git add -f src/../.planning/x && git commit -m "x"', 'git add -f :/.planning/x && git commit -m "x"', `git add -f ${absolute} && git commit -m "x"`];

    for (const command of commands) {
      assert.match(reasonOf(await decide(command)), /\.planning\/x/, command);
    }
  });

  it("reads Claude Code's heredoc commit message as text", async () => {
    write("src/a.ts", "two\n");
    git("add", "src/a.ts");

    const command = "git commit -m \"$(cat <<'EOF'\nTalk about .planning/STATE.md and .claude/ here\nEOF\n)\"";

    assert.deepEqual(await decide(command), { allow: true });
  });

  it("checks GSD's commit by the files it names and the index", async () => {
    const tool = "node .claude/gsd-core/bin/gsd-tools.cjs";

    write(".planning/STATE.md", "state\n");

    assert.match(reasonOf(await decide(`${tool} commit "docs" --files .planning/STATE.md`)), /\.planning\/STATE\.md/);
    assert.deepEqual(await decide(`${tool} commit "feat" --files src/a.ts`), { allow: true });
  });

  it("refuses a commit message with a Co-Authored-By trailer and tells the agent to commit again without it", async () => {
    write("src/a.ts", "three\n");
    git("add", "src/a.ts");

    const command = "git commit -m \"$(cat <<'EOF'\nFix the comments\n\nCo-Authored-By: Someone <s@example.com>\nEOF\n)\"";

    assert.match(reasonOf(await decide(command)), /Co-Authored-By trailer.*without it/);
  });

  it("refuses a trailer given in a second -m, as --trailer, or as --message=", async () => {
    write("src/a.ts", "five\n");
    git("add", "src/a.ts");

    for (const command of [
      'git commit -m "Fix" -m "Co-Authored-By: X <x@example.com>"',
      'git commit -m "Fix" --trailer "Co-Authored-By: X <x@example.com>"',
      'git commit --message="Fix" --trailer="Co-Authored-By: X <x@example.com>"',
    ]) {
      assert.match(reasonOf(await decide(command)), /Co-Authored-By trailer/, command);
    }
  });

  it("allows a Co-Authored-By line written to a file by a heredoc before a plain commit", async () => {
    write("src/a.ts", "six\n");
    git("add", "src/a.ts");

    const command = "cat >> CONTRIBUTING.md <<'EOF'\nCo-Authored-By: X <x@example.com>\nEOF\ngit commit -m x";

    assert.deepEqual(await decide(command), { allow: true });
  });

  it("allows a commit message that only mentions co-authors in prose", async () => {
    write("src/a.ts", "four\n");
    git("add", "src/a.ts");

    assert.deepEqual(await decide("git commit -m \"Fix the co-authored-by text in the docs\""), { allow: true });
  });

  it("leaves a command with no commit alone", async () => {
    write(".planning/STATE.md", "state\n");
    git("add", "-f", ".planning/STATE.md");

    assert.deepEqual(await decide("git status"), { allow: true });
    assert.deepEqual(await decide("ls -la"), { allow: true });
  });
});
