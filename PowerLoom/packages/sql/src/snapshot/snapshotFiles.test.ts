import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { snapshotFiles } from "./snapshotFiles";
import { writeSnapshot } from "./writeSnapshot";
import type { SnapshotManifest } from "./models/SnapshotManifest";

const manifest: SnapshotManifest = { name: "demo", source: { connection: "dev", database: "Db" }, include: [{ tables: ["m.*"] }] };
const scripts = { preData: "CREATE TABLE a\nGO\n", postData: "CREATE INDEX b\nGO\n", warnings: ["full-text catalog X is not generated."] };
const data = { tables: [{ table: "m.User", rows: 2, script: "INSERT 1\nGO\n" }, { table: "m.Role", rows: 1, script: "INSERT 2\nGO\n" }], warnings: ["m.Role.X (hierarchyid) is copied as NULL."] };

describe("snapshotFiles", () => {
  it("lists the scripts in load order and describes them in snapshot.json", () => {
    const files = snapshotFiles(manifest, scripts, data, new Date("2026-11-06T12:00:00Z"));
    const info = JSON.parse(files[files.length - 1].content);

    assert.deepEqual(files.map((file) => file.path), ["01-schema-pre.sql", "02-data/001-m.User.sql", "02-data/002-m.Role.sql", "03-schema-post.sql", "snapshot.json"]);
    assert.deepEqual(info.tables, [{ table: "m.User", rows: 2, file: "02-data/001-m.User.sql" }, { table: "m.Role", rows: 1, file: "02-data/002-m.Role.sql" }]);
    assert.equal(info.files.length, 4);
    assert.match(info.files[0].sha256, /^[0-9a-f]{64}$/);
    assert.equal(info.warnings.length, 2);
    assert.equal(info.createdAt, "2026-11-06T12:00:00.000Z");
  });
});

describe("writeSnapshot", () => {
  it("writes the files into a new folder and refuses a folder that already has content", async () => {
    const folder = await mkdtemp(join(tmpdir(), "snapshot-"));

    try {
      const files = snapshotFiles(manifest, scripts, data, new Date());

      await writeSnapshot(join(folder, "out"), files);
      assert.equal(await readFile(join(folder, "out", "02-data", "001-m.User.sql"), "utf8"), "INSERT 1\nGO\n");

      await writeFile(join(folder, "taken.txt"), "x");
      await assert.rejects(() => writeSnapshot(folder, files), /not empty/);
    } finally {
      await rm(folder, { recursive: true, force: true });
    }
  });
});
