import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { SqlReader } from "./SqlReader";
import { SqlWriter } from "./SqlWriter";

// Against a real SQL Server on this PC, to prove what the fake session cannot: that a dry run and an error leave no
// change, that #temp tables, USE and variables carry across GO, and that rows are streamed. Skipped unless
// POWERLOOM_LOCAL_SQL_TEST holds a loopback connection string whose login may create databases, e.g.
//   Server=127.0.0.1,14333;User ID=sa;Password=…;TrustServerCertificate=True
// (docker run -e ACCEPT_EULA=Y -e MSSQL_SA_PASSWORD=… -p 127.0.0.1:14333:1433 mcr.microsoft.com/mssql/server:2022-latest)
const SERVER = process.env.POWERLOOM_LOCAL_SQL_TEST;
const DATABASE = "powerloom_writer_itest";
const writer = new SqlWriter();
const reader = new SqlReader();

const inDatabase = (script: string, options: { dryRun?: boolean } = {}) => writer.execute(SERVER!, script, { database: DATABASE, ...options });

async function count(table: string): Promise<number> {
  const answer = await reader.query(SERVER!, `SELECT COUNT(*) FROM ${table}`, DATABASE);

  assert.ok(answer.ok, JSON.stringify(answer));

  return Number(answer.rows.rows[0][0]);
}

describe("SqlWriter against a local SQL Server", { skip: SERVER ? false : "POWERLOOM_LOCAL_SQL_TEST is not set" }, () => {
  before(async () => {
    const master = await writer.execute(SERVER!, "SELECT 1", { database: "master" });

    assert.ok(master.ok, JSON.stringify(master));
    await createDatabase();
    const created = await inDatabase("CREATE TABLE dbo.Account (Id int IDENTITY PRIMARY KEY, Name nvarchar(50) NOT NULL, Active bit NOT NULL DEFAULT 1)");

    assert.ok(created.ok, JSON.stringify(created));
  });

  after(async () => {
    await dropDatabase();
  });

  it("commits a multi-statement script and reports the rows affected per statement", async () => {
    const answer = await inDatabase("INSERT dbo.Account (Name) VALUES ('Acme'), ('Globex'), ('Initech');\nUPDATE dbo.Account SET Active = 0 WHERE Name <> 'Acme';\nDELETE dbo.Account WHERE Name = 'Initech'");

    assert.ok(answer.ok, JSON.stringify(answer));
    assert.deepEqual(answer.execution.rowsAffected, [3, 2, 1]);
    assert.equal(await count("dbo.Account"), 2);
  });

  it("leaves nothing behind after a dry run, and reports what it would have done", async () => {
    const before = await count("dbo.Account");

    const answer = await inDatabase("DELETE dbo.Account;\nSELECT COUNT(*) AS Remaining FROM dbo.Account", { dryRun: true });

    assert.ok(answer.ok, JSON.stringify(answer));
    assert.equal(answer.execution.dryRun, true);
    assert.deepEqual(answer.execution.rowsAffected.slice(0, 1), [before]);
    assert.deepEqual(answer.execution.resultSets[0].rows, [[0]]);
    assert.equal(await count("dbo.Account"), before);
  });

  it("rolls the whole script back when a later statement fails, and says which batch", async () => {
    const before = await count("dbo.Account");

    const answer = await inDatabase("INSERT dbo.Account (Name) VALUES ('Hooli')\nGO\nINSERT dbo.Account (Name) VALUES (NULL)");

    assert.ok(!answer.ok);
    assert.match(answer.message, /Batch 2 of 2/);
    assert.match(answer.message, /rolled back: nothing changed/);
    assert.equal(answer.errorNumber, 515);
    assert.equal(await count("dbo.Account"), before);
  });

  it("rolls back the statements before an error inside one batch", async () => {
    const before = await count("dbo.Account");

    const answer = await inDatabase("DELETE dbo.Account; INSERT dbo.Account (Name) VALUES (NULL)");

    assert.ok(!answer.ok);
    assert.equal(await count("dbo.Account"), before);
  });

  it("keeps a #temp table, a USE and the session across GO", async () => {
    const answer = await writer.execute(SERVER!, `USE ${DATABASE};\nGO\nSELECT Id, Name INTO #copy FROM dbo.Account\nGO\nSELECT COUNT(*) AS Copied FROM #copy\nGO\nSELECT DB_NAME() AS Db`);

    assert.ok(answer.ok, JSON.stringify(answer));
    assert.deepEqual(answer.execution.resultSets.map((set) => set.rows[0]), [[await count("dbo.Account")], [DATABASE]]);
  });

  it("returns at most 200 rows of a big result set but counts every row written", async () => {
    const answer = await inDatabase("INSERT dbo.Account (Name) SELECT TOP (1000) 'bulk' FROM sys.all_objects a CROSS JOIN sys.all_objects b;\nSELECT * FROM dbo.Account", { dryRun: true });

    assert.ok(answer.ok, JSON.stringify(answer));
    assert.equal(answer.execution.rowsAffected[0], 1000);
    assert.equal(answer.execution.resultSets[0].rows.length, 200);
    assert.equal(answer.execution.resultSets[0].truncated, true);
  });

  it("stops a COMMIT hidden in dynamic SQL instead of letting a dry run save changes", async () => {
    const before = await count("dbo.Account");

    const answer = await inDatabase("INSERT dbo.Account (Name) VALUES ('sneaky'); EXEC('COMMIT')", { dryRun: true });

    assert.ok(!answer.ok);
    assert.match(answer.message, /ended or nested the transaction/);
    assert.doesNotMatch(answer.message, /nothing changed/);
    assert.ok((await count("dbo.Account")) >= before);
  });

  it("refuses a remote server before connecting", async () => {
    const answer = await writer.execute("Server=10.0.0.5;Database=Pos;User ID=sa;Password=x", "DELETE dbo.Account");

    assert.ok(!answer.ok);
    assert.equal(answer.refused, true);
  });
});

async function createDatabase(): Promise<void> {
  await dropDatabase();

  const created = await new SqlWriterAdmin().run(`CREATE DATABASE ${DATABASE}`);

  assert.ok(created, "could not create the test database");
}

async function dropDatabase(): Promise<void> {
  await new SqlWriterAdmin().run(`IF DB_ID('${DATABASE}') IS NOT NULL BEGIN ALTER DATABASE ${DATABASE} SET SINGLE_USER WITH ROLLBACK IMMEDIATE; DROP DATABASE ${DATABASE}; END`);
}

// CREATE and DROP DATABASE can't run inside the writer's transaction, so the test's own setup uses the driver directly.
class SqlWriterAdmin {
  async run(statement: string): Promise<boolean> {
    const { default: sql } = await import("mssql");
    const pool = await new sql.ConnectionPool({ ...sql.ConnectionPool.parseConnectionString(SERVER!), database: "master" }).connect();

    try {
      await pool.request().batch(statement);

      return true;
    } finally {
      await pool.close();
    }
  }
}
