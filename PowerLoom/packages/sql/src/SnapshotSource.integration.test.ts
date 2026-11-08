import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import sql from "mssql";
import { SnapshotSource } from "./SnapshotSource";
import { exportSnapshot, generateSchemaScripts, planSnapshot, schemaDrift, schemaFingerprint, type SnapshotManifest } from "./snapshot";

// Against a real SQL Server on this PC: the snapshot reader returns every row (no 200-row cap), whole wide cells (no 300
// character cut) and rows of numbers only, and refuses a write. Skipped unless POWERLOOM_LOCAL_SQL_TEST holds a connection
// string whose login may create databases, e.g.
//   Server=127.0.0.1,14333;User ID=sa;Password=…;TrustServerCertificate=True
const SERVER = process.env.POWERLOOM_LOCAL_SQL_TEST;
const DATABASE = "powerloom_snapshot_itest";
const WIDE = "x".repeat(900);
const manifest: SnapshotManifest = { name: "itest", source: { connection: "local" }, include: [{ tables: ["dbo.*"] }], scrub: [{ column: "dbo.Account.Secret", mode: "constant", value: "scrubbed-{n}" }] };

async function execute(database: string, text: string): Promise<void> {
  const pool = await new sql.ConnectionPool({ ...sql.ConnectionPool.parseConnectionString(SERVER!), database }).connect();

  try {
    await pool.request().batch(text);
  } finally {
    await pool.close();
  }
}

describe("SnapshotSource against a local SQL Server", { skip: SERVER ? false : "POWERLOOM_LOCAL_SQL_TEST is not set" }, () => {
  before(async () => {
    await execute("master", `IF DB_ID('${DATABASE}') IS NOT NULL BEGIN ALTER DATABASE ${DATABASE} SET SINGLE_USER WITH ROLLBACK IMMEDIATE; DROP DATABASE ${DATABASE}; END; CREATE DATABASE ${DATABASE}`);
    await execute(DATABASE, `
      CREATE TABLE dbo.Account (Id int NOT NULL PRIMARY KEY, Name nvarchar(50) NOT NULL, Note nvarchar(max) NULL, Secret nvarchar(50) NOT NULL);
      CREATE TABLE dbo.Pair (A int NOT NULL, B int NOT NULL, PRIMARY KEY (A, B));
      INSERT INTO dbo.Account (Id, Name, Note, Secret)
        SELECT TOP (1000) ROW_NUMBER() OVER (ORDER BY (SELECT NULL)), N'it''s ' + CAST(ROW_NUMBER() OVER (ORDER BY (SELECT NULL)) AS nvarchar(10)), N'${WIDE}', N'real-secret' FROM sys.all_objects a CROSS JOIN sys.all_objects b;
      INSERT INTO dbo.Pair (A, B) VALUES (1, 2), (3, 4);`);
  });

  after(async () => {
    await execute("master", `IF DB_ID('${DATABASE}') IS NOT NULL BEGIN ALTER DATABASE ${DATABASE} SET SINGLE_USER WITH ROLLBACK IMMEDIATE; DROP DATABASE ${DATABASE}; END`);
  });

  it("plans and exports every row, whole, with the scrub rule applied on the server", async () => {
    const source = await SnapshotSource.open(SERVER!, DATABASE);

    try {
      const plan = await planSnapshot(manifest, source.run);
      const data = await exportSnapshot(manifest, plan, source.run);
      const account = data.tables.find((table) => table.table === "dbo.Account")!;
      const pair = data.tables.find((table) => table.table === "dbo.Pair")!;

      assert.deepEqual(plan.problems.filter((problem) => problem.level === "error"), []);
      assert.equal(account.rows, 1000);
      assert.ok(account.script.includes(WIDE), "a 900 character cell is copied whole");
      assert.ok(account.script.includes("N'it''s 1'"), "a quote is doubled");
      assert.ok(account.script.includes("N'scrubbed-1000'") && !account.script.includes("real-secret"), "the secret never leaves the source");
      assert.equal(pair.rows, 2);
      assert.match(pair.script, /\(1, 2\)/);
    } finally {
      await source.close();
    }
  });

  it("fingerprints the schema, so a changed table, a new procedure and a dropped table show as drift", async () => {
    const source = await SnapshotSource.open(SERVER!, DATABASE);

    try {
      const before = await schemaFingerprint(source.run);

      assert.deepEqual(schemaDrift(before, await schemaFingerprint(source.run)), []);
      await execute(DATABASE, "ALTER TABLE dbo.Pair ADD C int NULL");
      await execute(DATABASE, "CREATE PROCEDURE dbo.GetPairs AS SELECT A, B FROM dbo.Pair");
      await execute(DATABASE, "CREATE TABLE dbo.Temp (Id int)");
      await execute(DATABASE, "DROP TABLE dbo.Temp");

      const drift = schemaDrift(before, await schemaFingerprint(source.run));

      assert.deepEqual(drift, ["added: sql stored procedure dbo.GetPairs", "changed: table dbo.Pair"]);
    } finally {
      await source.close();
    }
  });

  it("generates the schema scripts and refuses a write", async () => {
    const source = await SnapshotSource.open(SERVER!, DATABASE);

    try {
      const scripts = await generateSchemaScripts(source.run);

      assert.match(scripts.preData, /CREATE TABLE \[dbo\]\.\[Account\]/);
      await assert.rejects(() => source.run("DELETE FROM dbo.Account"), /Only a SELECT/);
    } finally {
      await source.close();
    }
  });
});
