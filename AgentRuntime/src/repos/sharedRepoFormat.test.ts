import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, it } from "node:test";
import { objectFormatOf, refuseReftable } from "./sharedRepoFormat";

const folders: string[] = [];

function cloneWithConfig(config: string): string {
  const folder = mkdtempSync(join(tmpdir(), "repo-format-"));

  folders.push(folder);
  writeFileSync(join(folder, "config"), config);

  return folder;
}

afterEach(() => {
  folders.splice(0).forEach((folder) => rmSync(folder, { recursive: true, force: true }));
});

describe("the shared clone's format", () => {
  it("refuses refs stored as reftable, which the sandbox image's git cannot read, and accepts the usual files format", async () => {
    await assert.rejects(refuseReftable(cloneWithConfig("[core]\n\trepositoryformatversion = 1\n[extensions]\n\trefstorage = reftable\n")), /reftable/);
    await refuseReftable(cloneWithConfig("[core]\n\trepositoryformatversion = 1\n[extensions]\n\trefstorage = files\n"));
    await refuseReftable(cloneWithConfig("[core]\n\tbare = false\n"));
    await refuseReftable(join(tmpdir(), "no-such-clone"));
  });

  it("tells the object format of a clone that is not sha1, so the run's git dir can share it", async () => {
    assert.equal(await objectFormatOf(cloneWithConfig("[extensions]\n\tobjectformat = sha256\n")), "sha256");
    assert.equal(await objectFormatOf(cloneWithConfig("[core]\n\tbare = false\n")), null);
  });
});
