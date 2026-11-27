import assert from "node:assert/strict";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it, type TestContext } from "node:test";
import { loadSkills } from "@agenttools/runtime";
import { readLoadedSkill } from "./readLoadedSkill";
import { skillsPromptSection } from "./skillsPromptSection";

const SKILLS = [{ name: "csv-export", description: "Export CSV", body: "# CSV export" }];

function textOf(outcome: ReturnType<typeof readLoadedSkill>): string {
  return outcome.ok ? outcome.value.text : outcome.error;
}

async function skillFolder(t: TestContext, files: Record<string, string>): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), "loaded-skill-"));

  t.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(join(root, "demo"));
  await Promise.all(Object.entries(files).map(([name, text]) => writeFile(join(root, name), text)));

  return root;
}

describe("a run's loaded skills", () => {
  it("answer a skill's instructions, and refuse one the run doesn't load", () => {
    const loaded = readLoadedSkill(SKILLS, "csv-export");
    const unknown = readLoadedSkill(SKILLS, "nope");

    assert.deepEqual(loaded, { ok: true, value: { text: "# CSV export" } });
    assert.deepEqual(unknown, { ok: false, error: 'Unknown skill "nope". Available: csv-export.' });
  });

  it("are listed in the instructions with the tool that loads them", () => {
    assert.equal(skillsPromptSection(SKILLS), "## Skills\nLoad a skill with `skill_get` when its description fits your task:\n- csv-export: Export CSV");
    assert.equal(skillsPromptSection([]), "");
  });

  it("give the linked supporting files by name, without vault path guessing", async (t) => {
    const root = await skillFolder(t, {
      "demo/SKILL.md": "---\nname: demo\ndescription: Demo\n---\nRead [guideline](guideline.md#steps) and [template](./page-template.md).",
      "demo/guideline.md": "Use exact UI labels.",
      "demo/page-template.md": "## Overview",
    });
    const skills = await loadSkills([root], ["demo"]);

    assert.match(textOf(readLoadedSkill(skills, "demo")), /Supporting files: guideline.md, page-template.md\. Read them with skill_get\(name: "demo", file: /);
    assert.equal(textOf(readLoadedSkill(skills, "demo", "guideline.md")), "Use exact UI labels.");
    assert.equal(textOf(readLoadedSkill(skills, "demo", "page-template.md")), "## Overview");
  });

  // loadSkills keeps what may be preloaded (skillReferences.test.ts); the run's tool reads nothing but that.
  it("refuse a supporting file that wasn't preloaded", () => {
    const skills = [{ name: "demo", description: "Demo", body: "Body", supportingFiles: { "guideline.md": "Use exact UI labels." }, unavailableSupportingFiles: ["escape.md"] }];

    assert.match(textOf(readLoadedSkill(skills, "demo")), /Unavailable supporting files: escape.md/);

    for (const file of ["../outside.md", "escape.md", "unlinked.md", "/etc/passwd", "constructor"]) {
      const outcome = readLoadedSkill(skills, "demo", file);

      assert.equal(outcome.ok, false);
      assert.match(textOf(outcome), /Available: guideline.md\. These are skill files, not vault notes\./);
    }
  });
});
