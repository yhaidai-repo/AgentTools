import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { SqlLocalOutcome } from "./models/SqlLocalOutcome";
import { CONTAINER, DATABASE, INSTANCE, localSqlFixture, provisionedFixture, tarBody, type LocalSqlFixture } from "./testing/localSqlFixture";

function failureOf(outcome: SqlLocalOutcome<unknown>): { status: number; reason: string } {
  assert.equal(outcome.ok, false);

  return outcome as unknown as { status: number; reason: string };
}

async function loadedFixture(): Promise<LocalSqlFixture> {
  const fixture = await provisionedFixture();

  await fixture.service.load(INSTANCE, DATABASE, tarBody());

  return fixture;
}

describe("backups", () => {
  it("takes a manual backup of a database into the backup volume and answers its id, label, kind and size", async () => {
    const { sql, service } = await loadedFixture();

    const outcome = await service.createBackup(INSTANCE, { database: DATABASE, label: "before the experiment" });

    assert.equal(outcome.ok, true);
    assert.match(outcome.ok ? outcome.value.id : "", /^\d{8}T\d{6}-[0-9a-f]{8}$/);
    assert.deepEqual(outcome.ok && [outcome.value.label, outcome.value.kind, outcome.value.database], ["before the experiment", "manual", DATABASE]);
    assert.equal(outcome.ok && outcome.value.sizeBytes, 4096);
    assert.ok(sql.backupFiles.has(`/var/opt/mssql/backup/${outcome.ok ? outcome.value.id : ""}.bak`));
  });

  it("writes the backup as BACKUP DATABASE TO DISK with a checksum, in a quoted statement", async () => {
    const { sql, service } = await loadedFixture();

    await service.createBackup(INSTANCE, { database: DATABASE });

    assert.ok(sql.statements.some((statement) => /^BACKUP DATABASE \[Shop\] TO DISK = N'\/var\/opt\/mssql\/backup\/[0-9T-]+-[0-9a-f]{8}\.bak' WITH INIT, FORMAT, CHECKSUM$/.test(statement)));
  });

  it("answers 404 for a database that doesn't exist", async () => {
    const { service } = await provisionedFixture();

    assert.equal(failureOf(await service.createBackup(INSTANCE, { database: "Nope" })).status, 404);
  });

  it("answers 422 with the errors when SQL Server fails the backup, and writes no description of it", async () => {
    const { sql, service } = await loadedFixture();

    sql.backupError = "Cannot open backup device";

    const failure = failureOf(await service.createBackup(INSTANCE, { database: DATABASE }));

    assert.equal(failure.status, 422);
    assert.match(failure.reason, /Backing up Shop failed.*Cannot open backup device/);
    assert.equal(sql.metaFiles.size, 1);
  });

  it("removes the .bak when its description can't be saved, so no backup is left that nothing lists", async () => {
    const { sql, service } = await loadedFixture();

    const before = sql.backupFiles.size;

    sql.metaWriteError = "No space left on device";

    await assert.rejects(service.createBackup(INSTANCE, { database: DATABASE }), /No space left on device/);

    assert.equal(sql.backupFiles.size, before);
  });

  it("lists the backups newest first, template, manual and auto alike", async () => {
    const { service } = await loadedFixture();

    const manual = await service.createBackup(INSTANCE, { database: DATABASE, label: "m" });
    const listed = await service.listBackups(INSTANCE);

    assert.equal(listed.ok && listed.value.length, 2);
    assert.deepEqual(listed.ok && listed.value.map((backup) => backup.kind).sort(), ["manual", "template"]);
    assert.ok(manual.ok);
  });

  it("deletes a manual backup, both its files", async () => {
    const { sql, service } = await loadedFixture();
    const manual = await service.createBackup(INSTANCE, { database: DATABASE });
    const id = manual.ok ? manual.value.id : "";

    const outcome = await service.deleteBackup(INSTANCE, id);

    assert.equal(outcome.ok, true);
    assert.equal(sql.backupFiles.has(`/var/opt/mssql/backup/${id}.bak`), false);
    assert.equal(sql.metaFiles.has(`/var/opt/mssql/backup/${id}.json`), false);
  });

  it("refuses to delete the template with 409 and answers 404 for an unknown id and 400 for a path", async () => {
    const { service } = await loadedFixture();

    assert.equal(failureOf(await service.deleteBackup(INSTANCE, `template-${DATABASE}`)).status, 409);
    assert.equal(failureOf(await service.deleteBackup(INSTANCE, "20200101T000000-ffff")).status, 404);
    assert.equal(failureOf(await service.deleteBackup(INSTANCE, "../etc")).status, 400);
  });

  it("keeps the newest 20 automatic backups", async () => {
    const { service } = await loadedFixture();

    for (let round = 0; round < 23; round++) {
      await service.restore(INSTANCE, { backup: "template", database: DATABASE });
    }

    const listed = await service.listBackups(INSTANCE);
    const automatic = listed.ok ? listed.value.filter((backup) => backup.kind === "auto") : [];

    assert.equal(automatic.length, 20);
  });

  it("skips a json file in the backup folder that isn't a backup's", async () => {
    const { sql, service } = await loadedFixture();

    sql.metaFiles.set("/var/opt/mssql/backup/stray.json", "not json");

    const listed = await service.listBackups(INSTANCE);

    assert.equal(listed.ok && listed.value.length, 1);
  });
});

describe("working on a running instance only", () => {
  it("answers 404 for an instance that doesn't exist", async () => {
    const { service } = localSqlFixture();

    assert.equal(failureOf(await service.listBackups(INSTANCE)).status, 404);
    assert.equal(failureOf(await service.createBackup(INSTANCE, { database: DATABASE })).status, 404);
    assert.equal(failureOf(await service.reset(INSTANCE, DATABASE)).status, 404);
  });

  it("answers 422 for a stopped container, without running anything in it", async () => {
    const { docker, service } = await provisionedFixture();
    const before = docker.execs.length;

    docker.containers[0].state = "exited";

    const failure = failureOf(await service.listBackups(INSTANCE));

    assert.equal(failure.status, 422);
    assert.match(failure.reason, /exited/);
    assert.equal(docker.execs.length, before);
  });

  it("answers 422 while SQL Server doesn't accept connections", async () => {
    const { sql, service } = await provisionedFixture();

    sql.ready = false;

    const failure = failureOf(await service.listBackups(INSTANCE));

    assert.equal(failure.status, 422);
    assert.match(failure.reason, new RegExp(CONTAINER));
  });

  it("signs in with the derived password through the environment, never the arguments", async () => {
    const { docker, sql, service } = await provisionedFixture();
    const connection = await service.connection(INSTANCE);
    const password = connection.ok ? connection.value.password : "";

    sql.expectedPassword = password;
    docker.execs.length = 0;

    const listed = await service.listBackups(INSTANCE);
    const sqlcmdCalls = docker.execs.filter((call) => call.argv[0].endsWith("sqlcmd"));

    assert.equal(listed.ok, true);
    assert.ok(sqlcmdCalls.length > 0);
    sqlcmdCalls.forEach((call) => assert.ok(call.env.includes(`SQLCMDPASSWORD=${password}`)));
    docker.execs.forEach((call) => assert.equal(call.argv.join(" ").includes(password), false));
  });

  it("runs sqlcmd with the flags the scripts need, as the container's own user", async () => {
    const { docker, service } = await provisionedFixture();

    await service.listBackups(INSTANCE);

    const probe = docker.execs.find((call) => call.argv[0].endsWith("sqlcmd"));

    assert.equal(probe?.argv[0], "/opt/mssql-tools18/bin/sqlcmd");
    assert.deepEqual(probe?.argv.slice(1, 11), ["-S", "localhost", "-U", "sa", "-C", "-I", "-x", "-f", "65001", "-d"]);
    assert.equal(probe?.user, undefined);
  });
});
