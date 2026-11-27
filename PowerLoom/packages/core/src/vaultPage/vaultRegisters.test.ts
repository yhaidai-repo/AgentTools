import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it } from "node:test";
import { readVaultRegisters } from "./vaultRegisters";

const issue = (id: string) => `## ${id} Export drops the header\n> **Open** · Created 2026-10-01 · Updated 2026-10-01\n`;

it("reads only the asked project's registers, and the vault's WWW log either way", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "registers-of-project-"));
  t.after(() => rm(root, { recursive: true, force: true }));

  for (const [project, id] of [["shop", "KI-001"], ["crm", "KI-002"]]) {
    await mkdir(join(root, project!), { recursive: true });
    await writeFile(join(root, project!, `${project}-known-issues.md`), issue(id!));
  }

  const ofShop = await readVaultRegisters(root, "shop");
  const ofVault = await readVaultRegisters(root);

  assert.deepEqual(ofShop.issues.map((record) => record.id), ["KI-001"]);
  assert.deepEqual(ofVault.issues.map((record) => record.id).sort(), ["KI-001", "KI-002"]);
  assert.deepEqual(ofShop.www, ofVault.www);
});
