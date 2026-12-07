import assert from "node:assert/strict";
import { rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, it } from "node:test";
import { readLintRules } from "./readLintRules";
import { lintIn, makeVault, note } from "./testVault";

describe("readLintRules", () => {
  it("reads enums, required and conditional fields from the one yaml block under Frontmatter", async () => {
    const { fields, problems } = await readLintRules(await makeVault());
    const byKey = new Map(fields!.map((field) => [field.key, field]));

    assert.deepEqual(byKey.get("type"), { key: "type", allowed: ["business", "tech", "plan", "log"], requirement: "always" });
    assert.deepEqual(byKey.get("state"), { key: "state", allowed: ["planned", "merged"], requirement: "hubAndPlan" });
    assert.deepEqual(byKey.get("project"), { key: "project", allowed: null, requirement: "never" });
    assert.equal(byKey.get("verified_against")!.allowed, null);
    assert.equal(byKey.get("audience")!.allowed, null);
    assert.equal(byKey.has("other"), false);
    assert.deepEqual(problems, []);
  });

  it("reads the draft template's keys", async () => {
    const { draftKeys } = await readLintRules(await makeVault());

    assert.deepEqual(draftKeys, ["title", "type", "status", "captured", "source", "target"]);
  });

  it("turns a check off with a rules warning when its file is missing", async () => {
    const root = await makeVault();

    await rm(join(root, "POWERLOOM.md"));

    const { draftKeys, problems } = await readLintRules(root);

    assert.equal(draftKeys, null);
    assert.deepEqual(problems.map((file) => [file.path, file.issues[0].rule, file.issues[0].severity]), [["POWERLOOM.md", "rules", "warning"]]);
    assert.deepEqual(await lintIn(root, "draft/idea.md", "no frontmatter"), []);
  });

  it("turns the frontmatter checks off when the block is missing or does not parse", async () => {
    const root = await makeVault();

    for (const rules of ["## Frontmatter\nNo block here.\n", "## Frontmatter\n```yaml\ntitle: string # required\n- nonsense\n```\n"]) {
      await writeFile(join(root, "AGENTS.md"), rules);

      const { fields, problems } = await readLintRules(root);

      assert.equal(fields, null);
      assert.equal(problems[0].path, "AGENTS.md");
      assert.deepEqual(await lintIn(root, "shop/a-note.md", "no frontmatter"), []);
    }
  });

  it("reads rule files with Windows line ends", async () => {
    const root = await makeVault();

    await writeFile(join(root, "AGENTS.md"), "## Frontmatter\r\n```yaml\r\ntitle: string # required\r\n```\r\n");

    assert.deepEqual((await readLintRules(root)).fields, [{ key: "title", allowed: null, requirement: "always" }]);
    assert.deepEqual(await lintIn(root, "shop/a-note.md", note().replaceAll("\n", "\r\n")), []);
  });
});
