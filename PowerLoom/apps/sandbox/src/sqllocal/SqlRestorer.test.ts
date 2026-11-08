import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { SqlLocalOutcome } from "./models/SqlLocalOutcome";
import { DATABASE, INSTANCE, provisionedFixture, tarBody, type LocalSqlFixture } from "./testing/localSqlFixture";

function failureOf(outcome: SqlLocalOutcome<unknown>): { status: number; reason: string } {
  assert.equal(outcome.ok, false);

  return outcome as unknown as { status: number; reason: string };
}

async function loadedFixture(): Promise<LocalSqlFixture> {
  const fixture = await provisionedFixture();

  await fixture.service.load(INSTANCE, DATABASE, tarBody());

  return fixture;
}

// What an agent did to the loaded database after the template was taken.
function work(fixture: LocalSqlFixture): void {
  fixture.sql.databases.get(DATABASE)?.set("m.User", 7);
  fixture.sql.databases.get(DATABASE)?.set("m.Scratch", 4);
}

describe("restoring over a database", () => {
  it("takes an automatic backup first, restores the backup and reports what changed", async () => {
    const fixture = await loadedFixture();

    work(fixture);

    const outcome = await fixture.service.restore(INSTANCE, { backup: "template", database: DATABASE });

    assert.equal(outcome.ok, true);
    assert.equal(outcome.ok && outcome.value.restoredAs, DATABASE);
    assert.deepEqual(outcome.ok && outcome.value.discarded, [{ table: "m.Scratch", rowsBefore: 4, rowsAfter: 0 }, { table: "m.User", rowsBefore: 7, rowsAfter: 2 }]);
    assert.deepEqual(fixture.sql.databases.get(DATABASE), new Map([["m.User", 2], ["m.Role", 1]]));
  });

  it("keeps what it replaced in the automatic backup it names", async () => {
    const fixture = await loadedFixture();

    work(fixture);

    const outcome = await fixture.service.restore(INSTANCE, { backup: "template", database: DATABASE });
    const id = outcome.ok ? outcome.value.autoBackupId : null;
    const listed = await fixture.service.listBackups(INSTANCE);
    const auto = listed.ok ? listed.value.find((backup) => backup.id === id) : undefined;

    assert.deepEqual(auto && [auto.kind, auto.database], ["auto", DATABASE]);
    assert.match(auto?.label ?? "", /before restoring template-Shop/);
    assert.equal(fixture.sql.backupFiles.get(`/var/opt/mssql/backup/${id}.bak`)?.tables.get("m.User"), 7);
  });

  it("takes the database out of use for the restore and puts it back", async () => {
    const fixture = await loadedFixture();

    await fixture.service.restore(INSTANCE, { backup: "template", database: DATABASE });

    const restore = fixture.sql.statements.find((statement) => statement.includes("RESTORE DATABASE"));

    assert.match(restore ?? "", /^ALTER DATABASE \[Shop\] SET SINGLE_USER WITH ROLLBACK IMMEDIATE; RESTORE DATABASE \[Shop\] FROM DISK = N'\/var\/opt\/mssql\/backup\/template-Shop\.bak' WITH REPLACE, RECOVERY; ALTER DATABASE \[Shop\] SET MULTI_USER WITH ROLLBACK IMMEDIATE$/);
  });

  it("restores a backup by its id", async () => {
    const fixture = await loadedFixture();

    work(fixture);

    const manual = await fixture.service.createBackup(INSTANCE, { database: DATABASE, label: "mine" });

    fixture.sql.databases.get(DATABASE)?.set("m.User", 0);

    const outcome = await fixture.service.restore(INSTANCE, { backup: manual.ok ? manual.value.id : "", database: DATABASE });

    assert.deepEqual(outcome.ok && outcome.value.discarded, [{ table: "m.User", rowsBefore: 0, rowsAfter: 7 }]);
    assert.equal(fixture.sql.databases.get(DATABASE)?.get("m.User"), 7);
  });

  it("restores into a database that was dropped, without an automatic backup", async () => {
    const fixture = await loadedFixture();

    fixture.sql.databases.delete(DATABASE);

    const outcome = await fixture.service.restore(INSTANCE, { backup: "template", database: DATABASE });

    assert.equal(outcome.ok && outcome.value.autoBackupId, null);
    assert.deepEqual(outcome.ok && outcome.value.discarded, []);
    assert.equal(fixture.sql.databases.get(DATABASE)?.get("m.User"), 2);
  });

  it("answers 404 for an unknown backup and for the template of a database that has none", async () => {
    const fixture = await loadedFixture();

    assert.equal(failureOf(await fixture.service.restore(INSTANCE, { backup: "20200101T000000-ffffffff", database: DATABASE })).status, 404);
    assert.equal(failureOf(await fixture.service.restore(INSTANCE, { backup: "template", database: "Other" })).status, 404);
  });

  it("answers 400 for a backup id that is a path", async () => {
    const fixture = await loadedFixture();

    assert.equal(failureOf(await fixture.service.restore(INSTANCE, { backup: "../../etc/passwd", database: DATABASE })).status, 400);
  });

  it("answers 422 when the restore fails, after the automatic backup, and takes the database out of single-user mode", async () => {
    const fixture = await loadedFixture();

    work(fixture);
    fixture.sql.restoreError = "The backup set is damaged";

    const failure = failureOf(await fixture.service.restore(INSTANCE, { backup: "template", database: DATABASE }));
    const lastStatement = fixture.sql.statements[fixture.sql.statements.length - 1];

    assert.equal(failure.status, 422);
    assert.match(failure.reason, /Restoring template-Shop into Shop failed.*damaged/);
    assert.match(lastStatement, /^ALTER DATABASE \[Shop\] SET MULTI_USER/);
    assert.equal(fixture.sql.databases.get(DATABASE)?.get("m.User"), 7);
  });
});

describe("restoring under a new name", () => {
  it("restores the backup as the new database and replaces nothing, with no automatic backup", async () => {
    const fixture = await loadedFixture();

    work(fixture);

    const outcome = await fixture.service.restore(INSTANCE, { backup: "template", database: DATABASE, asDatabase: "Analysis" });

    assert.deepEqual(outcome.ok && outcome.value, { restoredAs: "Analysis", autoBackupId: null, discarded: [] });
    assert.equal(fixture.sql.databases.get("Analysis")?.get("m.User"), 2);
    assert.equal(fixture.sql.databases.get(DATABASE)?.get("m.User"), 7);
    assert.equal(fixture.sql.backupFiles.size, 1);
  });

  it("moves the files of the backup to names of the new database", async () => {
    const fixture = await loadedFixture();

    await fixture.service.restore(INSTANCE, { backup: "template", database: DATABASE, asDatabase: "Analysis" });

    const restore = fixture.sql.statements.find((statement) => statement.includes("RESTORE DATABASE"));

    assert.equal(restore, "RESTORE DATABASE [Analysis] FROM DISK = N'/var/opt/mssql/backup/template-Shop.bak' WITH RECOVERY, MOVE N'data' TO N'/var/opt/mssql/data/Analysis_0.mdf', MOVE N'log' TO N'/var/opt/mssql/data/Analysis_1.ldf'");
  });

  it("answers 409 for a name that is a database already, and 400 for an invalid or system name", async () => {
    const fixture = await loadedFixture();

    assert.equal(failureOf(await fixture.service.restore(INSTANCE, { backup: "template", database: DATABASE, asDatabase: DATABASE })).status, 409);
    assert.equal(failureOf(await fixture.service.restore(INSTANCE, { backup: "template", database: DATABASE, asDatabase: "a b" })).status, 400);
    assert.equal(failureOf(await fixture.service.restore(INSTANCE, { backup: "template", database: DATABASE, asDatabase: "master" })).status, 400);
    assert.equal(fixture.sql.databases.get(DATABASE)?.get("m.User"), 2);
  });
});

describe("resetting", () => {
  it("restores the template over the database after an automatic backup and says what it discards", async () => {
    const fixture = await loadedFixture();

    work(fixture);

    const outcome = await fixture.service.reset(INSTANCE, DATABASE);

    assert.equal(outcome.ok && outcome.value.restoredAs, DATABASE);
    assert.match(outcome.ok ? outcome.value.autoBackupId ?? "" : "", /^\d{8}T\d{6}-[0-9a-f]{8}$/);
    assert.deepEqual(outcome.ok && outcome.value.discarded.map((table) => table.table), ["m.Scratch", "m.User"]);
    assert.deepEqual(fixture.sql.databases.get(DATABASE), new Map([["m.User", 2], ["m.Role", 1]]));
  });

  it("answers 404 for a database without a template", async () => {
    const fixture = await provisionedFixture();

    assert.equal(failureOf(await fixture.service.reset(INSTANCE, DATABASE)).status, 404);
  });
});

describe("one call at a time per instance", () => {
  it("runs two loads of the same instance one after the other", async () => {
    const fixture = await provisionedFixture();

    const outcomes = await Promise.all([fixture.service.load(INSTANCE, "First", tarBody()), fixture.service.load(INSTANCE, "Second", tarBody())]);
    const stagedPaths = fixture.sql.scriptRuns.map((run) => run.path.split("/")[2]);
    const folders = [...new Set(stagedPaths)];

    assert.deepEqual(outcomes.map((outcome) => outcome.ok), [true, true]);
    assert.equal(stagedPaths.slice(0, 4).every((folder) => folder === folders[0]), true);
  });
});
