import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { writeBatchProblem } from "./writeBatchProblem";

describe("writeBatchProblem", () => {
  it("lets writes, schema changes, EXEC and multi-statement batches through", () => {
    const batches = [
      "INSERT dbo.Account (Name) VALUES ('Acme'); UPDATE dbo.Account SET Name = 'Acme 2' WHERE Name = 'Acme'; DELETE dbo.Account WHERE Id = 3",
      "CREATE TABLE dbo.Copy (Id int); EXEC dbo.Refresh @Id = 4; EXEC('SELECT 1')",
      "MERGE dbo.A AS t USING dbo.B AS s ON t.Id = s.Id WHEN MATCHED THEN UPDATE SET X = s.X;",
      "BEGIN TRY UPDATE dbo.A SET X = 1 END TRY BEGIN CATCH THROW END CATCH",
      "IF EXISTS (SELECT 1 FROM dbo.A) BEGIN DELETE dbo.A END",
      "SELECT t.Col AS x FROM Db.dbo.T AS t JOIN dbo.U ON U.Id = t.Id",
      "SELECT * FROM Pos.dbo.Account WHERE Total = 1.5",
    ];

    assert.deepEqual(batches.map(writeBatchProblem), batches.map(() => null));
  });

  it("refuses statements that end or split the transaction PowerLoom owns", () => {
    const batches = ["BEGIN TRAN; DELETE dbo.A; COMMIT", "begin transaction", "ROLLBACK", "COMMIT TRANSACTION", "SAVE TRAN s1", "BEGIN DISTRIBUTED TRANSACTION", "BEGIN TRY DELETE dbo.A END TRY BEGIN CATCH ROLLBACK END CATCH"];

    const problems = batches.map(writeBatchProblem);

    assert.ok(problems.every((problem) => problem !== null && /one transaction/.test(problem)), JSON.stringify(problems));
  });

  it("ignores transaction words inside strings, quoted names and comments", () => {
    const batches = ["INSERT dbo.Note (Text) VALUES ('please commit; rollback')", "SELECT [Commit], [Rollback] FROM dbo.Release", "DELETE dbo.A -- commit later\n/* rollback */"];

    assert.deepEqual(batches.map(writeBatchProblem), [null, null, null]);
  });

  it("refuses the ways to write to another server or to the PC", () => {
    const batches = [
      "INSERT INTO OPENROWSET('SQLNCLI', 'Server=10.0.0.5;', 'SELECT 1') VALUES (1)",
      "SELECT * FROM OPENQUERY(Remote, 'SELECT 1')",
      "SELECT * FROM OPENDATASOURCE('SQLNCLI', 'Data Source=10.0.0.1').Pos.dbo.A",
      "EXEC xp_cmdshell 'dir'",
      "EXEC sp_addlinkedserver @server = 'Remote'",
      "EXEC ('DELETE dbo.A') AT Remote",
      "INSERT Remote.Pos.dbo.Account (Name) VALUES ('x')",
      "UPDATE [Remote].[Pos].[dbo].[Account] SET Name = 'x'",
      "DELETE Remote...Account",
    ];

    const problems = batches.map(writeBatchProblem);

    assert.ok(problems.every((problem) => problem !== null && /stays on the local server/.test(problem)), JSON.stringify(problems));
  });

  it("refuses malformed text it can't scan", () => {
    assert.match(writeBatchProblem("INSERT t VALUES ('open") as string, /Malformed/);
    assert.match(writeBatchProblem("SELECT 1 /* open") as string, /Malformed/);
  });
});
