import assert from "node:assert/strict";
import { mkdtemp, mkdir, rm, writeFile, symlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { loadSkills } from "./loadSkills";

test("preloads linked skill guidelines and template, by their names in the skill", async t => {
  const root = await mkdtemp(join(tmpdir(), "skill-references-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(join(root, "demo"));
  await writeFile(join(root, "demo", "SKILL.md"), "---\nname: demo\ndescription: Demo\n---\nRead [guideline](guideline.md#steps) and [template](./page-template.md).");
  await writeFile(join(root, "demo", "guideline.md"), "Use exact UI labels.");
  await writeFile(join(root, "demo", "page-template.md"), "## Overview");
  const skills = await loadSkills([root], ["demo"]);
  assert.deepEqual(skills[0].supportingFiles, { "guideline.md": "Use exact UI labels.", "page-template.md": "## Overview" });
});

test("refuses traversal, unlinked files, missing files, external links and escaping symlinks", async t => {
  const root = await mkdtemp(join(tmpdir(), "skill-reference-boundary-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(join(root, "demo"));
  await writeFile(join(root, "outside.md"), "DO-NOT-READ");
  await writeFile(join(root, "demo", "unlinked.md"), "DO-NOT-READ");
  await writeFile(join(root, "demo", "SKILL.md"), "[outside](../outside.md) [external](https://example.test/a.md) [escape](escape.md) [missing](missing.md) [large](large.md)");
  await writeFile(join(root, "demo", "large.md"), "x".repeat(129 * 1024));
  await symlink(join(root, "outside.md"), join(root, "demo", "escape.md"));
  const skills = await loadSkills([root], ["demo"]);
  assert.deepEqual(skills[0].supportingFiles, {});
  assert.deepEqual(skills[0].unavailableSupportingFiles?.includes("escape.md"), true);
});

test("retains first-folder priority", async t => {
  const root = await mkdtemp(join(tmpdir(), "skill-reference-priority-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  for (const folder of ["first", "second"]) {
    await mkdir(join(root, folder, "demo"), { recursive: true });
    await writeFile(join(root, folder, "demo", "SKILL.md"), "[guide](guide.md)");
    await writeFile(join(root, folder, "demo", "guide.md"), folder);
  }
  const [skill] = await loadSkills([join(root, "first"), join(root, "second")], ["demo"]);
  assert.equal(skill.supportingFiles?.["guide.md"], "first");
});
