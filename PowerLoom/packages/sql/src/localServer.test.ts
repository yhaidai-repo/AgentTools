import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { localTargetOf, resolvesToLoopback } from "./localServer";

const hostOf = (connectionString: string, provisioned: string[] = []) => {
  const target = localTargetOf(connectionString, provisioned);

  return target.ok ? target.host : null;
};

describe("localTargetOf", () => {
  it("accepts the loopback hosts in every spelling the driver reads", () => {
    const strings = [
      "Server=localhost;Database=Pos",
      "Server=LOCALHOST,1433;Database=Pos",
      "Server=127.0.0.1;User ID=sa;Password=x",
      "Server=tcp:127.0.0.1,1444;Database=Pos",
      "Data Source=tcp:localhost,1433;Initial Catalog=Pos",
      "Address=localhost",
      "Network Address=127.0.0.1",
      "Server=localhost\\SQLEXPRESS",
      "Server=localhost,1433\\inst",
      "Server=[::1],1433",
      "Server=tcp:[::1],1433",
      "Server=::1",
      "Server=.",
      "Server=(local)",
      "Data Source=.\\SQLEXPRESS",
    ];

    assert.deepEqual(strings.map((text) => hostOf(text)), ["localhost", "localhost", "127.0.0.1", "127.0.0.1", "localhost", "localhost", "127.0.0.1", "localhost", "localhost", "::1", "::1", "::1", "localhost", "localhost", "localhost"]);
  });

  it("refuses the shared servers and every other host", () => {
    const strings = [
      "Server=10.0.0.5;Database=Pos",
      "Server=tcp:10.0.0.9,1433;Database=Pos",
      "Server=sql01.company.local",
      "Server=db.example.com;Database=Pos",
      "Server=host.docker.internal,1433",
      "Server=localhost.example.com",
      "Server=127.0.0.1:1433",
      "Server=127.0.0.2",
      "Server=0.0.0.0",
      "Server=[::ffff:10.0.0.1]",
    ];

    assert.deepEqual(strings.map((text) => hostOf(text)), strings.map(() => null));
  });

  it("checks the host the driver picks when the string names a server twice or by two keys, whatever the order", () => {
    const strings = [
      "Server=localhost;Data Source=10.0.0.1",
      "Data Source=10.0.0.1;Server=localhost;Database=Pos",
      "Server=localhost;Server=10.0.0.1",
      "Server=tcp:10.0.0.1,1433;Data Source=localhost;Address=10.0.0.5",
    ];

    assert.deepEqual(strings.map((text) => hostOf(text)), [null, null, null, "localhost"]);
  });

  it("returns the very config it checked, for the writer to connect with", () => {
    const target = localTargetOf("Server=tcp:localhost,1444;Database=Pos;User ID=sa;Password=secret");

    assert.ok(target.ok);
    assert.equal(target.config.server, "localhost");
    assert.equal(target.config.port, 1444);
    assert.equal(target.config.database, "Pos");
  });

  it("refuses a string that is not a SQL Server connection string, or uses named pipes", () => {
    const strings = ["", "just words", "Database=Pos", "Server=np:\\\\.\\pipe\\sql\\query", "Server= ;Database=Pos"];

    assert.deepEqual(strings.map((text) => hostOf(text)), strings.map(() => null));
  });

  it("accepts a host a provisioning feature registered, in any case, and no other host", () => {
    const provisioned = ["powerloom-sql-1"];

    assert.equal(hostOf("Server=PowerLoom-Sql-1,1433", provisioned), "powerloom-sql-1");
    assert.equal(hostOf("Server=powerloom-sql-2,1433", provisioned), null);
    assert.equal(hostOf("Server=powerloom-sql-1,1433"), null);
  });

  it("does not echo the password when it refuses", () => {
    const target = localTargetOf("Server=10.0.0.5;User ID=reader;Password=hunter2");

    assert.ok(!target.ok);
    assert.doesNotMatch(target.message, /hunter2/);
    assert.match(target.message, /10\.0\.0\.5/);
  });
});

describe("resolvesToLoopback", () => {
  it("needs no lookup for an address or a provisioned host", async () => {
    const neverCalled = async () => { throw new Error("looked up"); };

    assert.equal(await resolvesToLoopback("127.0.0.1", [], neverCalled), true);
    assert.equal(await resolvesToLoopback("::1", [], neverCalled), true);
    assert.equal(await resolvesToLoopback("powerloom-sql-1", ["powerloom-sql-1"], neverCalled), true);
  });

  it("accepts localhost when every address it resolves to is loopback", async () => {
    assert.equal(await resolvesToLoopback("localhost", [], async () => ["127.0.0.1", "::1"]), true);
  });

  it("refuses localhost when this PC maps it to another address, or to none", async () => {
    assert.equal(await resolvesToLoopback("localhost", [], async () => ["127.0.0.1", "10.0.0.5"]), false);
    assert.equal(await resolvesToLoopback("localhost", [], async () => []), false);
    assert.equal(await resolvesToLoopback("localhost", [], async () => { throw new Error("ENOTFOUND"); }), false);
  });
});
