import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { baseSkillFolders, userSkillsRoot } from "./envSkillFolders";

const saved = { SKILL_FOLDERS: process.env.SKILL_FOLDERS, USER_SKILLS_ROOT: process.env.USER_SKILLS_ROOT };

afterEach(() => {
  restore("SKILL_FOLDERS", saved.SKILL_FOLDERS);
  restore("USER_SKILLS_ROOT", saved.USER_SKILLS_ROOT);
});

function restore(name: string, value: string | undefined): void {
  if (value === undefined) {
    delete process.env[name];
  } else {
    process.env[name] = value;
  }
}

describe("baseSkillFolders", () => {
  it("splits SKILL_FOLDERS on colons and drops empty entries", () => {
    process.env.SKILL_FOLDERS = "/app/PowerLoom/skills::/skills:/app/DevHub/skills:";

    assert.deepEqual(baseSkillFolders(), ["/app/PowerLoom/skills", "/skills", "/app/DevHub/skills"]);
  });

  it("is empty without the variable", () => {
    delete process.env.SKILL_FOLDERS;

    assert.deepEqual(baseSkillFolders(), []);
  });
});

describe("userSkillsRoot", () => {
  it("is the trimmed USER_SKILLS_ROOT", () => {
    process.env.USER_SKILLS_ROOT = " /skills ";

    assert.equal(userSkillsRoot(), "/skills");
  });

  it("is null when blank or missing", () => {
    process.env.USER_SKILLS_ROOT = "  ";
    assert.equal(userSkillsRoot(), null);

    delete process.env.USER_SKILLS_ROOT;
    assert.equal(userSkillsRoot(), null);
  });
});
