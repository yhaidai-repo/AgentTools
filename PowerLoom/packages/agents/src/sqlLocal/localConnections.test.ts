import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { SqlConnectionSettings } from "@powerloom/core";
import { connectionNamed, pointsAt } from "./localConnections";

function connection(name: string, server: string): SqlConnectionSettings {
  return { name, server, database: "", connectionString: "", enabled: true };
}

describe("connectionNamed", () => {
  it("finds a connection by its name without regard to case", () => {
    const settings = { enabled: true, connections: [connection("Dev", "a"), connection("test", "b")] };

    assert.equal(connectionNamed(settings, "dev")?.server, "a");
    assert.equal(connectionNamed(settings, "other"), undefined);
  });
});

describe("pointsAt", () => {
  it("accepts the host alone, with a port, a protocol prefix or an instance, in any case", () => {
    for (const server of ["powerloom-sql-work-dev", "POWERLOOM-SQL-WORK-DEV,1433", "tcp:powerloom-sql-work-dev,1433", "powerloom-sql-work-dev\\INSTANCE"]) {
      assert.equal(pointsAt(connection("dev", server), "powerloom-sql-work-dev"), true, server);
    }
  });

  it("refuses another host, including one that only starts with this host's name", () => {
    for (const server of ["localhost", "powerloom-sql-work-dev2", "x.powerloom-sql-work-dev", ""]) {
      assert.equal(pointsAt(connection("dev", server), "powerloom-sql-work-dev"), false, server);
    }
  });
});
