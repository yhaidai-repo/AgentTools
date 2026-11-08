import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { SqlLocalOutcome } from "./models/SqlLocalOutcome";
import { DATABASE, INSTANCE, SNAPSHOT_FOLDER, provisionedFixture, tarBody } from "./testing/localSqlFixture";

function failureOf(outcome: SqlLocalOutcome<unknown>): { status: number; reason: string } {
  assert.equal(outcome.ok, false);

  return outcome as unknown as { status: number; reason: string };
}

describe("loading a snapshot folder", () => {
  it("creates the database, runs the scripts in order and checks every table against snapshot.json", async () => {
    const { sql, service } = await provisionedFixture();

    const outcome = await service.load(INSTANCE, DATABASE, tarBody());

    assert.equal(outcome.ok, true);
    assert.deepEqual(outcome.ok && outcome.value.tables, [{ table: "m.User", expected: 2, loaded: 2 }, { table: "m.Role", expected: 1, loaded: 1 }]);
    assert.deepEqual(outcome.ok && [outcome.value.mismatches, outcome.value.errors, outcome.value.warnings], [[], [], []]);
    assert.deepEqual(sql.databases.get(DATABASE), new Map([["m.User", 2], ["m.Role", 1]]));
  });

  it("runs 01-schema-pre, every 02-data file in file-name order, then 03-schema-post", async () => {
    const { sql, service } = await provisionedFixture();

    await service.load(INSTANCE, DATABASE, tarBody());

    assert.deepEqual(sql.scriptRuns.map((run) => run.path.slice(run.path.indexOf("/", 5) + 1)), ["01-schema-pre.sql", "02-data/001-m.User.sql", "02-data/002-m.Role.sql", "03-schema-post.sql"]);
    assert.deepEqual(sql.scriptRuns.map((run) => run.database), [DATABASE, DATABASE, DATABASE, DATABASE]);
  });

  it("stops at the first error of the schema and data scripts, but runs the post-data script through its errors", async () => {
    const { sql, service } = await provisionedFixture();

    await service.load(INSTANCE, DATABASE, tarBody());

    assert.deepEqual(sql.scriptRuns.map((run) => run.stopOnError), [true, true, true, false]);
  });

  it("takes the template backup of the database after a clean load", async () => {
    const { sql, service } = await provisionedFixture();

    const outcome = await service.load(INSTANCE, DATABASE, tarBody());
    const backups = await service.listBackups(INSTANCE);

    assert.equal(outcome.ok && outcome.value.templateBackupId, `template-${DATABASE}`);
    assert.deepEqual(backups.ok && backups.value.map((backup) => [backup.id, backup.kind, backup.database]), [[`template-${DATABASE}`, "template", DATABASE]]);
    assert.equal(sql.backupFiles.get(`/var/opt/mssql/backup/template-${DATABASE}.bak`)?.tables.get("m.User"), 2);
  });

  it("removes the unpacked folder from the container", async () => {
    const { sql, service } = await provisionedFixture();

    await service.load(INSTANCE, DATABASE, tarBody());

    assert.equal(sql.staged.size, 0);
  });

  it("replaces the template of the database on a second load into a new database name", async () => {
    const { service } = await provisionedFixture();

    await service.load(INSTANCE, DATABASE, tarBody());
    await service.load(INSTANCE, "Other", tarBody());

    const backups = await service.listBackups(INSTANCE);

    assert.deepEqual(backups.ok && backups.value.map((backup) => backup.id).sort(), ["template-Other", "template-Shop"]);
  });

  it("reports a data error as an error, drops the database and takes no template", async () => {
    const { sql, service } = await provisionedFixture();

    sql.snapshotFolder["02-data/001-m.User.sql"] = "ROWS m.User 1\nFAIL Msg 515, Level 16, State 2, Server x, Line 1\\nCannot insert NULL";

    const outcome = await service.load(INSTANCE, DATABASE, tarBody());

    assert.equal(outcome.ok, true);
    assert.equal(outcome.ok && outcome.value.errors[0], "02-data/001-m.User.sql: Msg 515, Level 16, State 2, Server x, Line 1: Cannot insert NULL");
    assert.match(outcome.ok ? outcome.value.errors[1] : "", /was dropped/);
    assert.equal(outcome.ok && outcome.value.templateBackupId, null);
    assert.equal(sql.databases.has(DATABASE), false);
    assert.equal(sql.scriptRuns.length, 2);
    assert.equal(sql.backupFiles.size, 0);
  });

  it("reports a schema error the same way and runs no data script", async () => {
    const { sql, service } = await provisionedFixture();

    sql.snapshotFolder["01-schema-pre.sql"] = "FAIL Msg 2714, Level 16, State 6, Server x, Line 1\\nThere is already an object";

    const outcome = await service.load(INSTANCE, DATABASE, tarBody());

    assert.match(outcome.ok ? outcome.value.errors[0] : "", /^01-schema-pre\.sql: Msg 2714/);
    assert.equal(sql.scriptRuns.length, 1);
  });

  it("allows a corrected load after a failed one", async () => {
    const { sql, service } = await provisionedFixture();

    sql.snapshotFolder["01-schema-pre.sql"] = "FAIL Msg 1, Level 16";
    await service.load(INSTANCE, DATABASE, tarBody());
    sql.snapshotFolder["01-schema-pre.sql"] = SNAPSHOT_FOLDER["01-schema-pre.sql"];

    const second = await service.load(INSTANCE, DATABASE, tarBody());

    assert.equal(second.ok && second.value.templateBackupId, `template-${DATABASE}`);
  });

  it("reports post-data errors as warnings and still takes the template", async () => {
    const { sql, service } = await provisionedFixture();

    sql.snapshotFolder["03-schema-post.sql"] = "FAIL Msg 7601, Level 16, State 1, Server x, Line 4\\nCannot use a CONTAINS predicate\nINDEX ix\nFAIL Msg 7601, Level 16, State 1, Server x, Line 9\\nSecond";

    const outcome = await service.load(INSTANCE, DATABASE, tarBody());

    assert.deepEqual(outcome.ok && outcome.value.errors, []);
    assert.equal(outcome.ok && outcome.value.warnings.length, 2);
    assert.match(outcome.ok ? outcome.value.warnings[0] : "", /Msg 7601.*CONTAINS/);
    assert.equal(outcome.ok && outcome.value.templateBackupId, `template-${DATABASE}`);
  });

  it("lists the tables whose loaded rows differ from snapshot.json and takes no template", async () => {
    const { sql, service } = await provisionedFixture();

    sql.snapshotFolder["02-data/001-m.User.sql"] = "ROWS m.User 1";

    const outcome = await service.load(INSTANCE, DATABASE, tarBody());

    assert.deepEqual(outcome.ok && outcome.value.mismatches, [{ table: "m.User", expected: 2, loaded: 1 }]);
    assert.equal(outcome.ok && outcome.value.tables.length, 2);
    assert.equal(outcome.ok && outcome.value.templateBackupId, null);
    assert.equal(sql.databases.has(DATABASE), true);
  });

  it("loads into a database that exists and is empty", async () => {
    const { sql, service } = await provisionedFixture();

    sql.addDatabase(DATABASE);

    const outcome = await service.load(INSTANCE, DATABASE, tarBody());

    assert.equal(outcome.ok && outcome.value.templateBackupId, `template-${DATABASE}`);
  });

  it("refuses with 409 a database that has tables, and changes nothing", async () => {
    const { sql, service } = await provisionedFixture();

    sql.addDatabase(DATABASE, { "dbo.Mine": 5 });

    const failure = failureOf(await service.load(INSTANCE, DATABASE, tarBody()));

    assert.equal(failure.status, 409);
    assert.deepEqual(sql.databases.get(DATABASE), new Map([["dbo.Mine", 5]]));
    assert.equal(sql.scriptRuns.length, 0);
  });

  it("refuses with 400 a body that is not a tar", async () => {
    const { sql, service } = await provisionedFixture();

    sql.unpackError = "tar: This does not look like a tar archive";

    const failure = failureOf(await service.load(INSTANCE, DATABASE, tarBody()));

    assert.equal(failure.status, 400);
    assert.match(failure.reason, /does not look like a tar/);
  });

  it("refuses with 400 a folder without the schema script or snapshot.json", async () => {
    const { sql, service } = await provisionedFixture();

    delete sql.snapshotFolder["snapshot.json"];

    const failure = failureOf(await service.load(INSTANCE, DATABASE, tarBody()));

    assert.equal(failure.status, 400);
    assert.match(failure.reason, /snapshot\.json/);
    assert.equal(sql.staged.size, 0);
  });

  it("refuses with 400 a snapshot.json that isn't a snapshot description", async () => {
    const { sql, service } = await provisionedFixture();

    sql.snapshotFolder["snapshot.json"] = JSON.stringify({ tables: [{ table: "m.User" }] });

    assert.equal(failureOf(await service.load(INSTANCE, DATABASE, tarBody())).status, 400);
  });

  it("refuses with 400 an invalid or system database name before reading the body", async () => {
    const { sql, service } = await provisionedFixture();

    assert.equal(failureOf(await service.load(INSTANCE, "a b", tarBody())).status, 400);
    assert.equal(failureOf(await service.load(INSTANCE, "master", tarBody())).status, 400);
    assert.equal(sql.staged.size, 0);
  });

  it("loads a folder without data or post-data scripts", async () => {
    const { sql, service } = await provisionedFixture();

    sql.snapshotFolder = { "01-schema-pre.sql": "TABLE a.B", "snapshot.json": JSON.stringify({ tables: [{ table: "a.B", rows: 0 }] }) };

    const outcome = await service.load(INSTANCE, DATABASE, tarBody());

    assert.equal(outcome.ok && outcome.value.templateBackupId, `template-${DATABASE}`);
    assert.deepEqual(outcome.ok && outcome.value.warnings, []);
  });

  it("reports a count that fails as an error, without a template", async () => {
    const { sql, service } = await provisionedFixture();

    sql.snapshotFolder["snapshot.json"] = JSON.stringify({ tables: [{ table: "m.Gone", rows: 1 }] });

    const outcome = await service.load(INSTANCE, DATABASE, tarBody());

    assert.match(outcome.ok ? outcome.value.errors[0] : "", /Counting the loaded rows failed.*m\.Gone/);
    assert.equal(outcome.ok && outcome.value.templateBackupId, null);
  });
});
