import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type sql from "mssql";
import { SqlWriter } from "./SqlWriter";
import type { BatchOutcome } from "./models/BatchOutcome";
import type { WriteSession } from "./models/WriteSession";

const LOCAL = "Server=localhost,1433;Database=Pos_Local;User ID=sa;Password=secret;TrustServerCertificate=True";
const REMOTE = "Server=10.0.0.5;Database=Pos_Dev;User ID=sa;Password=secret";
const loopbackOnly = async () => ["127.0.0.1", "::1"];

const empty: BatchOutcome = { rowsAffected: [], resultSets: [], omittedResultSets: 0, messages: [] };

interface FakeOptions {
  /** Batch number (1-based) that the server refuses, with this error. */
  failAt?: { batch: number; error: Error };
  outcomes?: BatchOutcome[];
  openTransactions?: number[];
  commitFails?: Error;
}

// A session that remembers every call, in order, and the configs it was opened with.
function fakeWriter(options: FakeOptions = {}) {
  const calls: string[] = [];
  const configs: sql.config[] = [];
  let batch = 0;
  let trancountCall = 0;
  const session: WriteSession = {
    begin: async () => { calls.push("begin"); },
    runBatch: async (text) => {
      batch++;
      calls.push(`batch ${text}`);

      if (options.failAt?.batch === batch) {
        throw options.failAt.error;
      }

      return options.outcomes?.[batch - 1] ?? empty;
    },
    openTransactions: async () => options.openTransactions?.[trancountCall++] ?? 1,
    commit: async () => {
      calls.push("commit");

      if (options.commitFails) {
        throw options.commitFails;
      }
    },
    rollback: async () => { calls.push("rollback"); },
    close: async () => { calls.push("close"); },
  };
  const writer = new SqlWriter(async (config) => (configs.push(config), calls.push("open"), session), loopbackOnly);

  return { writer, calls, configs };
}

function serverError(number: number, message: string): Error {
  return Object.assign(new Error(message), { number });
}

describe("SqlWriter.execute", () => {
  it("refuses a remote server without connecting, however the string spells it", async () => {
    const strings = [REMOTE, "Server=tcp:10.0.0.9,1433;Database=Pos", "Data Source=10.0.0.1;Server=localhost", "Server=db.example.com", "just words"];

    for (const connectionString of strings) {
      const { writer, calls } = fakeWriter();

      const answer = await writer.execute(connectionString, "DELETE dbo.Account");

      assert.equal(answer.ok, false, connectionString);
      assert.equal(!answer.ok && answer.refused, true, connectionString);
      assert.deepEqual(calls, [], connectionString);
    }
  });

  it("refuses localhost when this PC resolves it to another address", async () => {
    const calls: string[] = [];
    const writer = new SqlWriter(async () => { calls.push("open"); throw new Error("connected"); }, async () => ["10.0.0.5"]);

    const answer = await writer.execute(LOCAL, "DELETE dbo.Account");

    assert.equal(!answer.ok && answer.refused, true);
    assert.deepEqual(calls, []);
  });

  it("accepts loopback hosts and commits the script's one transaction", async () => {
    const strings = [LOCAL, "Server=127.0.0.1;Database=Pos", "Server=tcp:[::1],1433;Database=Pos", "Server=.\\SQLEXPRESS"];

    for (const connectionString of strings) {
      const { writer, calls } = fakeWriter();

      const answer = await writer.execute(connectionString, "INSERT dbo.Account (Name) VALUES ('Acme')");

      assert.equal(answer.ok, true, connectionString);
      assert.deepEqual(calls, ["open", "begin", "batch INSERT dbo.Account (Name) VALUES ('Acme')", "commit", "close"], connectionString);
    }
  });

  it("runs a multi-statement script as GO-separated batches in order, in one transaction", async () => {
    const { writer, calls } = fakeWriter({ outcomes: [{ ...empty, rowsAffected: [3, 1] }, empty, { ...empty, rowsAffected: [7] }] });
    const script = "UPDATE dbo.A SET X = 1; DELETE dbo.B WHERE Id = 2\nGO\nEXEC dbo.Refresh\nGO\nINSERT dbo.C SELECT * FROM dbo.D";

    const answer = await writer.execute(LOCAL, script);

    assert.ok(answer.ok);
    assert.deepEqual(calls, ["open", "begin", "batch UPDATE dbo.A SET X = 1; DELETE dbo.B WHERE Id = 2\n", "batch EXEC dbo.Refresh\n", "batch INSERT dbo.C SELECT * FROM dbo.D", "commit", "close"]);
    assert.equal(answer.execution.batches, 3);
    assert.deepEqual(answer.execution.rowsAffected, [3, 1, 7]);
    assert.equal(answer.execution.dryRun, false);
  });

  it("rolls the whole script back when a statement fails, and stops there", async () => {
    const { writer, calls } = fakeWriter({ failAt: { batch: 2, error: serverError(547, "The DELETE statement conflicted with the REFERENCE constraint") } });

    const answer = await writer.execute(LOCAL, "INSERT dbo.A VALUES (1)\nGO\nDELETE dbo.B\nGO\nINSERT dbo.C VALUES (2)");

    assert.ok(!answer.ok);
    assert.match(answer.message, /Batch 2 of 3: The DELETE statement conflicted/);
    assert.match(answer.message, /rolled back: nothing changed/);
    assert.equal(answer.errorNumber, 547);
    assert.deepEqual(calls, ["open", "begin", "batch INSERT dbo.A VALUES (1)\n", "batch DELETE dbo.B\n", "rollback", "close"]);
  });

  it("does not label a single batch", async () => {
    const { writer } = fakeWriter({ failAt: { batch: 1, error: serverError(208, "Invalid object name 'dbo.Missing'.") } });

    const answer = await writer.execute(LOCAL, "DELETE dbo.Missing");

    assert.ok(!answer.ok);
    assert.match(answer.message, /^Invalid object name/);
  });

  it("leaves no change after a dry run: it runs everything, rolls back, and reports", async () => {
    const { writer, calls } = fakeWriter({ outcomes: [{ ...empty, rowsAffected: [12] }] });

    const answer = await writer.execute(LOCAL, "UPDATE dbo.Account SET Active = 0", { dryRun: true });

    assert.ok(answer.ok);
    assert.equal(answer.execution.dryRun, true);
    assert.deepEqual(answer.execution.rowsAffected, [12]);
    assert.deepEqual(calls, ["open", "begin", "batch UPDATE dbo.Account SET Active = 0", "rollback", "close"]);
    assert.ok(!calls.includes("commit"));
  });

  it("reports an error in a dry run as a failure too, rolled back once", async () => {
    const { writer, calls } = fakeWriter({ failAt: { batch: 1, error: serverError(515, "Cannot insert the value NULL") } });

    const answer = await writer.execute(LOCAL, "INSERT dbo.A (Name) VALUES (NULL)", { dryRun: true });

    assert.ok(!answer.ok);
    assert.deepEqual(calls.filter((call) => call === "rollback" || call === "commit"), ["rollback"]);
  });

  it("rolls back and says so when the commit itself fails", async () => {
    const { writer, calls } = fakeWriter({ commitFails: serverError(3930, "The current transaction cannot be committed") });

    const answer = await writer.execute(LOCAL, "UPDATE dbo.A SET X = 1");

    assert.ok(!answer.ok);
    assert.match(answer.message, /cannot be committed/);
    assert.match(answer.message, /rolled back/);
    assert.deepEqual(calls.slice(-3), ["commit", "rollback", "close"]);
  });

  it("stops and rolls back when a batch left the transaction other than it found it", async () => {
    const { writer, calls } = fakeWriter({ openTransactions: [1, 0] });

    const answer = await writer.execute(LOCAL, "INSERT dbo.A VALUES (1)\nGO\nEXEC('COMMIT')\nGO\nINSERT dbo.B VALUES (2)");

    assert.ok(!answer.ok);
    assert.match(answer.message, /Batch 2 of 3: A statement ended or nested the transaction/);
    assert.ok(!calls.includes("commit"));
    assert.ok(!calls.some((call) => call.includes("dbo.B")));
    assert.deepEqual(calls.slice(-2), ["rollback", "close"]);
  });

  it("does not claim a rollback when the server says a statement ended the transaction", async () => {
    const { writer } = fakeWriter({ failAt: { batch: 1, error: serverError(266, "Transaction count after EXECUTE indicates a mismatching number of BEGIN and COMMIT statements. Previous count = 1, current count = 0.") } });

    const answer = await writer.execute(LOCAL, "INSERT dbo.A VALUES (1); EXEC('COMMIT')");

    assert.ok(!answer.ok);
    assert.match(answer.message, /Transaction count after EXECUTE/);
    assert.match(answer.message, /may be saved already/);
    assert.doesNotMatch(answer.message, /nothing changed/);
  });

  it("refuses a script that carries its own transaction control, before connecting", async () => {
    const { writer, calls } = fakeWriter();

    const answer = await writer.execute(LOCAL, "BEGIN TRAN\nDELETE dbo.A\nCOMMIT");

    assert.ok(!answer.ok);
    assert.equal(answer.refused, true);
    assert.match(answer.message, /one transaction/);
    assert.deepEqual(calls, []);
  });

  it("refuses an empty script, and a GO with a count, before connecting", async () => {
    const { writer, calls } = fakeWriter();

    const empties = await writer.execute(LOCAL, "GO\n  \nGO");
    const counted = await writer.execute(LOCAL, "INSERT dbo.A VALUES (1)\nGO 3");

    assert.ok(!empties.ok && !counted.ok);
    assert.match(empties.message, /empty/);
    assert.match(counted.message, /GO with a count/);
    assert.deepEqual(calls, []);
  });

  it("opens the database the call names, never as part of the script, without read-only intent", async () => {
    const { writer, configs } = fakeWriter();

    await writer.execute(`${LOCAL};ApplicationIntent=ReadOnly`, "UPDATE dbo.A SET X = 1", { database: "  Pos_Other " });

    assert.equal(configs[0].database, "Pos_Other");
    assert.equal(configs[0].server, "localhost");
    assert.equal(configs[0].options?.readOnlyIntent, false);
    assert.deepEqual(configs[0].pool, { min: 0, max: 1 });
    assert.ok((configs[0].requestTimeout ?? 0) > 30_000);
  });

  it("keeps the connection string's database when the call names none", async () => {
    const { writer, configs } = fakeWriter();

    await writer.execute(LOCAL, "UPDATE dbo.A SET X = 1");

    assert.equal(configs[0].database, "Pos_Local");
  });

  it("answers a refused login as denied and never begins", async () => {
    const calls: string[] = [];
    const login = Object.assign(new Error("Login failed for user 'sa'."), { code: "ELOGIN", number: 18456 });
    const writer = new SqlWriter(async () => { calls.push("open"); throw login; }, loopbackOnly);

    const answer = await writer.execute(LOCAL, "UPDATE dbo.A SET X = 1");

    assert.ok(!answer.ok);
    assert.equal(answer.denied, true);
    assert.doesNotMatch(answer.message, /rolled back/);
    assert.deepEqual(calls, ["open"]);
  });

  it("caps the result sets it returns and counts the rest", async () => {
    const set = { columns: ["a"], rows: [[1]], truncated: false, moreResultSets: 0 };
    const { writer } = fakeWriter({ outcomes: [{ ...empty, resultSets: Array(8).fill(set) }, { ...empty, resultSets: Array(8).fill(set), omittedResultSets: 2 }] });

    const answer = await writer.execute(LOCAL, "SELECT 1\nGO\nSELECT 2");

    assert.ok(answer.ok);
    assert.equal(answer.execution.resultSets.length, 10);
    assert.equal(answer.execution.omittedResultSets, 8);
  });
});

describe("SqlWriter with PowerLoom's record of the SQL containers it started", () => {
  const CONTAINER = "powerloom-sql-work-projects-pvs";
  const containerString = `Server=${CONTAINER},1433;Database=Pvs_Development;User ID=sa;Password=secret;TrustServerCertificate=True`;

  const ADDRESS = "172.18.0.5";
  const record = (name: string = CONTAINER) => ({ name, address: ADDRESS });
  // Docker's DNS answers the container's own name with its address; anything else resolves to loopback.
  const dockerDns = async (host: string) => (host === CONTAINER ? [ADDRESS] : ["127.0.0.1", "::1"]);

  function writerWith(provisioned: () => Promise<readonly { name: string; address: string }[]>, resolve: (host: string) => Promise<string[]> = dockerDns) {
    const calls: string[] = [];
    const session = { begin: async () => { calls.push("begin"); }, runBatch: async () => empty, openTransactions: async () => 1, commit: async () => { calls.push("commit"); }, rollback: async () => { calls.push("rollback"); }, close: async () => { calls.push("close"); } } as unknown as WriteSession;
    const writer = new SqlWriter(async () => (calls.push("open"), session), resolve, provisioned);

    return { writer, calls };
  }

  it("accepts the host of a container the record lists, for a dry run and a commit", async () => {
    const { writer, calls } = writerWith(async () => [record()]);

    const dry = await writer.execute(containerString, "UPDATE dbo.Account SET Active = 0", { dryRun: true });
    const committed = await writer.execute(containerString, "UPDATE dbo.Account SET Active = 0");

    assert.equal(dry.ok, true);
    assert.equal(committed.ok, true);
    assert.deepEqual(calls.filter((call) => call === "open" || call === "commit" || call === "rollback"), ["open", "rollback", "open", "commit"]);
  });

  it("refuses a host the record does not list, without connecting", async () => {
    const { writer, calls } = writerWith(async () => [record()]);

    const answer = await writer.execute("Server=powerloom-sql-other-dev,1433;Database=Pos;User ID=sa;Password=secret", "DELETE dbo.Account");

    assert.equal(!answer.ok && answer.refused, true);
    assert.match(!answer.ok ? answer.message : "", /"powerloom-sql-other-dev" isn't one/);
    assert.deepEqual(calls, []);
  });

  it("refuses a typed connection string that names a container the record does not list, whatever the connection is called", async () => {
    const { writer, calls } = writerWith(async () => []);

    const answer = await writer.execute(containerString, "DELETE dbo.Account");

    assert.equal(!answer.ok && answer.refused, true);
    assert.deepEqual(calls, []);
  });

  it("refuses a listed container whose name resolves to another address than its record's, as a spoofed answer would", async () => {
    const { writer, calls } = writerWith(async () => [record()], async () => ["10.0.0.66"]);

    const answer = await writer.execute(containerString, "DELETE dbo.Account");

    assert.equal(!answer.ok && answer.refused, true);
    assert.match(!answer.ok ? answer.message : "", /doesn't resolve to this PC's loopback address/);
    assert.deepEqual(calls, []);
  });

  it("refuses a listed container whose name does not resolve at all", async () => {
    const { writer, calls } = writerWith(async () => [record()], async () => { throw new Error("ENOTFOUND"); });

    const answer = await writer.execute(containerString, "DELETE dbo.Account");

    assert.equal(!answer.ok && answer.refused, true);
    assert.deepEqual(calls, []);
  });

  it("refuses an address even when the record lists it", async () => {
    const { writer, calls } = writerWith(async () => [record("10.0.0.5")]);

    const answer = await writer.execute(REMOTE, "DELETE dbo.Account");

    assert.equal(!answer.ok && answer.refused, true);
    assert.deepEqual(calls, []);
  });

  it("refuses everything non-local when the record can't be read", async () => {
    const { writer, calls } = writerWith(async () => { throw new Error("the sandbox service is down"); });

    const answer = await writer.execute(containerString, "DELETE dbo.Account");

    assert.equal(!answer.ok && answer.refused, true);
    assert.deepEqual(calls, []);
  });

  it("still accepts the loopback hosts when the record is empty or can't be read", async () => {
    const { writer } = writerWith(async () => { throw new Error("down"); });

    assert.equal((await writer.execute(LOCAL, "INSERT dbo.Account (Name) VALUES ('Acme')")).ok, true);
  });

  it("asks the record on every call, so a container started meanwhile counts at once", async () => {
    let hosts: { name: string; address: string }[] = [];
    const { writer } = writerWith(async () => hosts);

    const before = await writer.execute(containerString, "DELETE dbo.Account");

    hosts = [record()];

    const after = await writer.execute(containerString, "DELETE dbo.Account");

    assert.equal(before.ok, false);
    assert.equal(after.ok, true);
  });
});

