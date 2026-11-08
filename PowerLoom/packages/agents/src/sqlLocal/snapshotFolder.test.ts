import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { describe, it } from "node:test";
import { readSnapshotFolder, resolveSnapshotFolder } from "./snapshotFolder";
import { fakeVault } from "./sqlLocalTestKit";

const FOLDER = ".sql-snapshots/shop/20261108T101500Z";

function sha(text: string): string {
  return createHash("sha256").update(text).digest("hex");
}

// A snapshot folder as the export writes it: the scripts, and snapshot.json listing them with their checksums.
function snapshotFiles(overrides: Record<string, string> = {}): Record<string, string> {
  const scripts: Record<string, string> = { "01-schema-pre.sql": "CREATE TABLE t (id int);", "02-data/001-dbo.t.sql": "INSERT t VALUES (1);", "03-schema-post.sql": "CREATE INDEX i ON t(id);" };
  const info = JSON.stringify({ name: "shop", files: Object.entries(scripts).map(([path, content]) => ({ path, sha256: sha(content) })) });
  const files: Record<string, string> = { [`${FOLDER}/snapshot.json`]: info };

  for (const [path, content] of Object.entries(scripts)) {
    files[`${FOLDER}/${path}`] = content;
  }

  return { ...files, ...overrides };
}

describe("resolveSnapshotFolder", () => {
  it("takes an export folder under .sql-snapshots as it is, without a trailing slash", async () => {
    const vault = fakeVault({});

    assert.deepEqual(await resolveSnapshotFolder(vault, `${FOLDER}/`), { ok: true, folder: FOLDER });
  });

  it("resolves a manifest name to its newest export through latest.json", async () => {
    const vault = fakeVault({ ".sql-snapshots/shop/latest.json": JSON.stringify({ folder: FOLDER, createdAt: "2026-11-08T10:15:00Z", schemaFingerprint: {} }) });

    assert.deepEqual(await resolveSnapshotFolder(vault, "shop"), { ok: true, folder: FOLDER });
  });

  it("says so when the name has no latest.json or it cannot be read", async () => {
    const missing = await resolveSnapshotFolder(fakeVault({}), "shop");
    const broken = await resolveSnapshotFolder(fakeVault({ ".sql-snapshots/shop/latest.json": "{not json" }), "shop");

    assert.equal(missing.ok, false);
    assert.equal(broken.ok, false);
    assert.match((missing as { message: string }).message, /No export of shop was found/);
  });

  it("refuses folders outside .sql-snapshots and any path that climbs out", async () => {
    const vault = fakeVault({});

    for (const input of ["team/notes/shop", ".sql-snapshots/../secrets/x", ".sql-snapshots/shop", "/etc/passwd/x", ".sql-snapshots/shop/../../x"]) {
      assert.equal((await resolveSnapshotFolder(vault, input)).ok, false, input);
    }
  });

  it("refuses a latest.json that points outside .sql-snapshots", async () => {
    const vault = fakeVault({ ".sql-snapshots/shop/latest.json": JSON.stringify({ folder: "notes/private/x" }) });

    assert.equal((await resolveSnapshotFolder(vault, "shop")).ok, false);
  });

  it("refuses a name that is no manifest name", async () => {
    assert.equal((await resolveSnapshotFolder(fakeVault({}), "..")).ok, false);
  });
});

describe("readSnapshotFolder", () => {
  it("reads snapshot.json first and then the listed scripts, in their order", async () => {
    const read = await readSnapshotFolder(fakeVault(snapshotFiles()), FOLDER);

    assert.equal(read.ok, true);
    assert.deepEqual(read.ok && read.entries.map((entry) => entry.path), ["snapshot.json", "01-schema-pre.sql", "02-data/001-dbo.t.sql", "03-schema-post.sql"]);
    assert.equal(read.ok && read.entries[2].content, "INSERT t VALUES (1);");
  });

  it("refuses a folder with no snapshot.json", async () => {
    const read = await readSnapshotFolder(fakeVault({}), FOLDER);

    assert.equal(read.ok, false);
    assert.match(read.ok ? "" : read.message, /not a snapshot folder/);
  });

  it("refuses a listed file that is missing", async () => {
    const files = snapshotFiles();

    delete files[`${FOLDER}/02-data/001-dbo.t.sql`];

    const read = await readSnapshotFolder(fakeVault(files), FOLDER);

    assert.match(read.ok ? "" : read.message, /02-data\/001-dbo\.t\.sql is listed in snapshot\.json but missing/);
  });

  it("refuses a script whose checksum no longer matches, so a changed export is not loaded", async () => {
    const read = await readSnapshotFolder(fakeVault(snapshotFiles({ [`${FOLDER}/01-schema-pre.sql`]: "DROP DATABASE x;" })), FOLDER);

    assert.match(read.ok ? "" : read.message, /does not match the checksum/);
  });

  it("refuses a list that names a file a snapshot does not have", async () => {
    const info = JSON.stringify({ files: [{ path: "01-schema-pre.sql", sha256: "x" }, { path: "../../other.sql", sha256: "x" }] });

    const read = await readSnapshotFolder(fakeVault(snapshotFiles({ [`${FOLDER}/snapshot.json`]: info })), FOLDER);

    assert.match(read.ok ? "" : read.message, /is not one a snapshot has/);
  });

  it("refuses a list without the schema script", async () => {
    const read = await readSnapshotFolder(fakeVault(snapshotFiles({ [`${FOLDER}/snapshot.json`]: JSON.stringify({ files: [] }) })), FOLDER);

    assert.match(read.ok ? "" : read.message, /01-schema-pre\.sql is not listed/);
  });
});
