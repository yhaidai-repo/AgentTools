import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, readdir, rm, stat, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import { CODEX_HOME_PREFIX, codexGsdExtensions } from "./codexGsdExtensions";
import { removeGsdExtensions, sweepGsdExtensions } from "./gsdExtensions";

// A link needs a privilege on Windows; the test then goes on without it (the Linux run of this file has it).
async function link(target: string, path: string): Promise<void> {
  try {
    await symlink(target, path);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "EPERM") {
      throw error;
    }
  }
}

describe("what a GSD run on Codex is given", () => {
  let root: string;
  let worktree: string;

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), "codex-gsd-ext-"));
    worktree = join(root, "w");
    await mkdir(join(worktree, ".codex", "skills", "gsd-plan-phase"), { recursive: true });
    await mkdir(join(worktree, ".codex", "skills", "gsd-ship"), { recursive: true });
    await writeFile(join(worktree, ".codex", "skills", "gsd-plan-phase", "SKILL.md"), "plan skill");
    await writeFile(join(worktree, ".codex", "skills", "gsd-ship", "SKILL.md"), "ship skill");
  });

  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  it("copies the install's skills into a home of the runner's own, where the CLI looks for a user's skills", async () => {
    const extensions = await codexGsdExtensions(worktree, root);
    const home = extensions.cliHome!;

    assert.equal(home.startsWith(join(root, CODEX_HOME_PREFIX)), true);
    assert.deepEqual((await readdir(join(home, ".agents", "skills"))).sort(), ["gsd-plan-phase"]);
    assert.equal(await readFile(join(home, ".agents", "skills", "gsd-plan-phase", "SKILL.md"), "utf8"), "plan skill");
    assert.deepEqual({ ...extensions, cliHome: undefined }, { plugins: [], skills: [], agents: {}, settings: {}, cliHome: undefined });
  });

  it("leaves out the skills that push or open a pull request: a mentioned skill is loaded by the CLI itself, where no tool policy sees it", async () => {
    await mkdir(join(worktree, ".codex", "skills", "gsd-pr-branch"), { recursive: true });
    await writeFile(join(worktree, ".codex", "skills", "gsd-pr-branch", "SKILL.md"), "pr skill");

    const home = (await codexGsdExtensions(worktree, root)).cliHome!;

    assert.deepEqual(await readdir(join(home, ".agents", "skills")), ["gsd-plan-phase"]);
  });

  it("copies plain files only, under plain names: a link, a folder in a skill and an odd name are left out", async () => {
    await link(join(root, "secret.md"), join(worktree, ".codex", "skills", "gsd-plan-phase", "linked.md"));
    await mkdir(join(worktree, ".codex", "skills", "gsd-plan-phase", "nested"));
    await writeFile(join(worktree, ".codex", "skills", "gsd-plan-phase", "odd name.md"), "x");
    await mkdir(join(worktree, ".codex", "skills", "Evil Name"));
    await writeFile(join(worktree, ".codex", "skills", "stray.md"), "x");
    await link(root, join(worktree, ".codex", "skills", "gsd-linked"));

    const home = (await codexGsdExtensions(worktree, root)).cliHome!;

    assert.deepEqual((await readdir(join(home, ".agents", "skills"))).sort(), ["gsd-plan-phase"]);
    assert.deepEqual(await readdir(join(home, ".agents", "skills", "gsd-plan-phase")), ["SKILL.md"]);
  });

  it("makes an empty home when the install has no skills", async () => {
    const home = (await codexGsdExtensions(join(root, "none"), root)).cliHome!;

    assert.deepEqual(await readdir(join(home, ".agents", "skills")), []);
  });

  it("removes the home with the run's other extensions, and sweeps the old ones a cut-off run left", async () => {
    const extensions = await codexGsdExtensions(worktree, root);
    const old = await codexGsdExtensions(worktree, root);

    await removeGsdExtensions(extensions);

    assert.equal(await stat(extensions.cliHome!).then(() => true, () => false), false);
    assert.equal(await sweepGsdExtensions(root, 60 * 60 * 1000), 0);
    assert.equal(await sweepGsdExtensions(root, -1), 1);
    assert.equal(await stat(old.cliHome!).then(() => true, () => false), false);
  });
});
