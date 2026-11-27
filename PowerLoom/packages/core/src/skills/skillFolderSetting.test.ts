import assert from "node:assert/strict";
import { test } from "node:test";
import { DEFAULT_SKILL_FOLDER_SETTING, isWritableSkillFolder, resolveSkillFolders, skillFolderSettingProblem } from "./skillFolderSetting";

const BASE = ["/app/PowerLoom/skills", "/skills", "/app/DevHub/skills"];

test("resolveSkillFolders replaces the user's root by its enabled folders in their order", () => {
  const setting = { folders: [{ path: "work", enabled: true }, { path: "old", enabled: false }, { path: ".", enabled: true }], uploadFolder: "work" };

  const folders = resolveSkillFolders(BASE, "/skills", setting);

  assert.deepEqual(folders, ["/app/PowerLoom/skills", "/skills/work", "/skills", "/app/DevHub/skills"]);
});

test("resolveSkillFolders keeps the base folders when the install has no user root", () => {
  assert.deepEqual(resolveSkillFolders(BASE, null, DEFAULT_SKILL_FOLDER_SETTING), BASE);
});

test("skillFolderSettingProblem refuses paths outside the root, duplicates and a switched-off upload folder", () => {
  const outside = { folders: [{ path: "../etc", enabled: true }], uploadFolder: "../etc" };
  const twice = { folders: [{ path: "a", enabled: true }, { path: "a", enabled: true }], uploadFolder: "a" };
  const uploadOff = { folders: [{ path: "a", enabled: false }, { path: ".", enabled: true }], uploadFolder: "a" };

  assert.match(skillFolderSettingProblem(outside) ?? "", /isn't a folder inside/);
  assert.match(skillFolderSettingProblem(twice) ?? "", /listed twice/);
  assert.match(skillFolderSettingProblem(uploadOff) ?? "", /switched on/);
  assert.equal(skillFolderSettingProblem(DEFAULT_SKILL_FOLDER_SETTING), null);
});

test("isWritableSkillFolder allows PowerLoom's folder and the user's, not DevHub or a look-alike prefix", () => {
  assert.equal(isWritableSkillFolder("/app/PowerLoom/skills", "/app/PowerLoom/skills", "/skills"), true);
  assert.equal(isWritableSkillFolder("/skills/work", "/app/PowerLoom/skills", "/skills"), true);
  assert.equal(isWritableSkillFolder("/skills-other", "/app/PowerLoom/skills", "/skills"), false);
  assert.equal(isWritableSkillFolder("/app/DevHub/skills", "/app/PowerLoom/skills", "/skills"), false);
});
