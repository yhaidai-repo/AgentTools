import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it } from "node:test";
import { readVaultNote } from "./readVaultNote";

const link = (target: string, path: string) => symlink(target, path, process.platform === "win32" ? "junction" : "dir");

it("reads a note, null for a missing one, and refuses a path that leaves the vault or goes through a link", async (t) => {
  const folder = await mkdtemp(join(tmpdir(), "vault-read-"));
  t.after(() => rm(folder, { recursive: true, force: true }));
  const root = join(folder, "vault"), outside = join(folder, "outside");
  await mkdir(join(root, "project"), { recursive: true });
  await mkdir(outside);
  await writeFile(join(root, "project", "a.md"), "inside");
  await writeFile(join(outside, "existing.md"), "outside");
  await link(outside, join(root, "project", "alias"));

  assert.equal(await readVaultNote(root, "project/a.md"), "inside");
  assert.equal(await readVaultNote(root, "project/none.md"), null);
  await assert.rejects(readVaultNote(root, "../outside/existing.md"));
  await assert.rejects(readVaultNote(root, "project/alias/existing.md"));
});
