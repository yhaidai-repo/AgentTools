import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";
import { missingSkillFolder, skillFolderChoices } from "./skillFolderChoices";

const SKILLS = [
  "at-root",
  "work/deploy",
  "work/deploy/references/example",
  "work/team/review",
  "a/b/c/third-level",
  "a/b/c/d/fourth-level",
  ".trash/removed",
  ".hidden/secret",
];

describe("skill folder choices", () => {
  let root = "";

  before(async () => {
    root = await mkdtemp(join(tmpdir(), "skill-folders-"));
    await Promise.all(SKILLS.map((skill) => addSkill(root, skill)));
    await mkdir(join(root, "empty/nothing-here"), { recursive: true });
  });

  after(() => rm(root, { recursive: true, force: true }));

  it("offers the root and the folders holding skills, three levels down", async () => {
    const choices = await skillFolderChoices(root);

    assert.deepEqual(choices, [".", "a/b/c", "work", "work/team"]);
  });

  it("offers only the root when it can't be read", async () => {
    const choices = await skillFolderChoices(join(root, "not-mounted"));

    assert.deepEqual(choices, ["."]);
  });

  it("names the first listed folder that isn't under the root", async () => {
    const present = await missingSkillFolder(root, [".", "work", "empty"]);
    const missing = await missingSkillFolder(root, ["work", "gone", "also-gone"]);
    const file = await missingSkillFolder(root, ["at-root/SKILL.md"]);

    assert.equal(present, null);
    assert.equal(missing, "gone");
    assert.equal(file, "at-root/SKILL.md");
  });
});

async function addSkill(root: string, folder: string): Promise<void> {
  await mkdir(join(root, folder), { recursive: true });
  await writeFile(join(root, folder, "SKILL.md"), "---\ndescription: test\n---\n");
}
