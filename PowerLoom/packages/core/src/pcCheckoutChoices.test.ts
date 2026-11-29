import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, describe, it } from "node:test";
import { pcCheckoutChoices, pcCheckoutChoicesWithWorktrees } from "./pcCheckoutChoices";

const repos = [
  { kind: "local" as const, name: "repo-one", excluded: false },
  { kind: "ado" as const, name: "ado-repo", excluded: false },
  { kind: "local" as const, name: "repo-off", excluded: true },
  { kind: "local" as const, name: "repo-two", excluded: false },
];

describe("the PC checkouts PowerLoom knows", () => {
  it("are the enabled local repositories as folders of the repos folder", () => {
    assert.deepEqual(pcCheckoutChoices(repos, "D:/Projects"), [
      { label: "repo-one", path: "D:/Projects/repo-one" },
      { label: "repo-two", path: "D:/Projects/repo-two" },
    ]);
  });

  it("take the repos folder with or without a closing slash", () => {
    assert.equal(pcCheckoutChoices(repos, "D:\\Projects\\")[0].path, "D:\\Projects/repo-one");
    assert.equal(pcCheckoutChoices(repos, " D:/Projects/ ")[0].path, "D:/Projects/repo-one");
  });

  it("are none without a repos folder, so the form falls back to a typed path", () => {
    assert.deepEqual(pcCheckoutChoices(repos, undefined), []);
    assert.deepEqual(pcCheckoutChoices(repos, "  "), []);
  });

  it("are none for a vault with no local repository", () => {
    assert.deepEqual(pcCheckoutChoices([repos[1]], "D:/Projects"), []);
  });
});

describe("the worktrees of the PC checkouts", () => {
  const roots: string[] = [];

  async function mountWith(layout: Record<string, string>): Promise<string> {
    const mount = await mkdtemp(join(tmpdir(), "pc-worktrees-"));

    roots.push(mount);

    for (const [file, text] of Object.entries(layout)) {
      await mkdir(join(mount, dirname(file)), { recursive: true });
      await writeFile(join(mount, file), text);
    }

    return mount;
  }

  after(() => Promise.all(roots.map((root) => rm(root, { recursive: true, force: true }))));

  it("follow each repository's main checkout as `<repo> · <branch or folder>` with the PC path of the worktree", async () => {
    const mount = await mountWith({
      "repo-one/.git/worktrees/a/gitdir": "D:/Projects/repo-one/.claude/worktrees/a/.git\n",
      "repo-one/.git/worktrees/a/HEAD": "ref: refs/heads/bugfix/1-first\n",
      "repo-one/.claude/worktrees/a/file.txt": "x",
      "repo-one/.git/worktrees/b/gitdir": "D:\\Projects\\repo-one\\.claude\\worktrees\\detached\\.git\n",
      "repo-one/.git/worktrees/b/HEAD": "0123456789abcdef\n",
      "repo-one/.claude/worktrees/detached/file.txt": "x",
    });

    const choices = await pcCheckoutChoicesWithWorktrees(repos, "D:/Projects", mount);

    assert.deepEqual(choices, [
      { label: "repo-one", path: "D:/Projects/repo-one" },
      { label: "repo-one · bugfix/1-first", path: "D:/Projects/repo-one/.claude/worktrees/a" },
      { label: "repo-one · detached", path: "D:/Projects/repo-one/.claude/worktrees/detached" },
      { label: "repo-two", path: "D:/Projects/repo-two" },
    ]);
  });

  it("leave out a worktree outside the repos folder, one whose folder is gone, and a repository without worktrees", async () => {
    const mount = await mountWith({
      "repo-one/.git/worktrees/outside/gitdir": "E:/Elsewhere/wt/.git\n",
      "repo-one/.git/worktrees/gone/gitdir": "D:/Projects/repo-one/.claude/worktrees/gone/.git\n",
    });

    assert.deepEqual((await pcCheckoutChoicesWithWorktrees(repos, "D:/Projects", mount)).map((choice) => choice.label), ["repo-one", "repo-two"]);
  });

  it("are none without a repos folder", async () => {
    assert.deepEqual(await pcCheckoutChoicesWithWorktrees(repos, "", "/nowhere"), []);
  });
});
