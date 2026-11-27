import assert from "node:assert/strict";
import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it } from "node:test";
import { readCodeRuleNotes } from "./codeRuleNotes";

const note = (id: string, status: string) => ["## Naming", `### ${id} Name things`, `> **${status}** · decision · Created: 2026-11-14`, "- Applies to: all", "- Why: clarity", "- Source: PR 1; PR 2"].join("\n");

it("reads the global note, a repo note and a repo named global, and skips files that are not notes", async () => {
  const root = await mkdtemp(join(tmpdir(), "code-rule-notes-"));
  const folder = join(root, "code-rules");

  await mkdir(folder);
  await writeFile(join(folder, "global.md"), note("GR-001", "Active"));
  await writeFile(join(folder, "shop.md"), note("RV-001", "Retired"));
  await writeFile(join(folder, "repo-global.md"), note("RV-001", "Active"));
  await writeFile(join(folder, "_report-template.md"), note("RV-009", "Active"));
  await writeFile(join(folder, ".shop.md.lock"), "x");

  const rows = await readCodeRuleNotes(root);
  const byKey = Object.fromEntries(rows.map((row) => [row.key, row]));

  assert.deepEqual(rows.map((row) => row.key).sort(), ["global/GR-001", "repo-global/RV-001", "shop/RV-001"]);
  assert.equal(byKey["global/GR-001"].repo, null);
  assert.equal(byKey["repo-global/RV-001"].repo, "global");
  assert.equal(byKey["shop/RV-001"].repo, "shop");
  assert.equal(byKey["shop/RV-001"].path, "code-rules/shop.md");
  assert.equal(byKey["shop/RV-001"].isActive, false);
  assert.equal(byKey["global/GR-001"].origin, "decision");
  assert.deepEqual(byKey["global/GR-001"].sources, ["PR 1", "PR 2"]);
});

it("gives no rules for a vault without a code-rules folder", async () => {
  const root = await mkdtemp(join(tmpdir(), "code-rule-notes-"));

  assert.deepEqual(await readCodeRuleNotes(root), []);
});
