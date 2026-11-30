import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import { freeVaultFolders } from "./freeVaultFolders";

describe("the folders the Vaults dialog offers", () => {
  let root = "";
  const saved = { dir: process.env.VAULTS_DIR, exclude: process.env.VAULTS_EXCLUDE };

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), "vaults-"));

    for (const folder of ["adoa", "work-projects", "powerloom-backlog", ".obsidian"]) {
      await mkdir(join(root, folder));
    }

    await writeFile(join(root, "notes.md"), "a file, not a folder");
    process.env.VAULTS_DIR = root;
    process.env.VAULTS_EXCLUDE = "powerloom-backlog";
  });

  afterEach(async () => {
    restore("VAULTS_DIR", saved.dir);
    restore("VAULTS_EXCLUDE", saved.exclude);
    await rm(root, { recursive: true, force: true });
  });

  it("leaves out the vaults, hidden folders, files and the excluded backlog vault", async () => {
    assert.deepEqual(await freeVaultFolders(["adoa"]), ["work-projects"]);
  });

  it("follows the configured exclusion instead of a fixed name", async () => {
    process.env.VAULTS_EXCLUDE = "work-projects";

    assert.deepEqual(await freeVaultFolders([]), ["adoa", "powerloom-backlog"]);
  });

  it("offers none when the vaults root can't be read", async () => {
    process.env.VAULTS_DIR = join(root, "missing");

    assert.deepEqual(await freeVaultFolders([]), []);
  });
});

function restore(name: string, value: string | undefined): void {
  if (value === undefined) {
    delete process.env[name];
    return;
  }

  process.env[name] = value;
}
