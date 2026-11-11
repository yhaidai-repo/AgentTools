import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { claimRequestText } from "./claimRequest";
import type { RecordedQuery } from "./models/RecordedQuery";
import { failed, kit, NOW, ok, toolNamed } from "./sqlLocalTestKit";

const listed = [{ vault: "work", name: "dev", host: "powerloom-sql-work-dev", state: "running", createdAt: "2026-11-08T10:00:00Z", hostPort: 14330 }];

describe("sql_local_status", () => {
  it("shows the state, the claim and who wrote in the window", async () => {
    const claim = { tool: "sql_local_claim", request: claimRequestText({ name: "dev", minutes: 30, until: new Date(NOW.getTime() + 18 * 60_000), owner: "powerloom-run-9", note: "rebuilding orders" }) };
    const writes = [{ agentId: "data-fixer", runId: 9, tool: "sql_execute", writes: 3, lastAt: new Date(NOW.getTime() - 4 * 60_000) }, { agentId: "helper", runId: null, tool: "sql_local_load", writes: 1, lastAt: new Date(NOW.getTime() - 9 * 60_000) }];
    const { tools, queries, entries } = kit({ answers: { listSql: ok(listed) }, logRows: (query: RecordedQuery) => (query.groupBy.length > 0 ? writes : [claim]) });

    const result = await toolNamed(tools, "sql_local_status").handler({ name: "dev" });

    assert.match(result.text, /dev is running \(powerloom-sql-work-dev\)\. From this PC: localhost,14330 \(127\.0\.0\.1 only\)\./);
    assert.match(result.text, /dev is claimed by powerloom-run-9 for another 18 min \(until 2026-11-08T12:18:00Z\): rebuilding orders\./);
    assert.match(result.text, /Writes in the last 15 min:/);
    assert.match(result.text, /\| data-fixer \| run 9 \| sql_execute \| 3 \| 4 \|/);
    assert.match(result.text, /\| helper \| chat \| sql_local_load \| 1 \| 9 \|/);
    assert.equal(queries.length, 2);
    assert.equal(entries[0].rows, 2);
  });

  it("includes the caller's own writes, unlike the guard", async () => {
    const { tools, queries } = kit({ answers: { listSql: ok(listed) } });

    await toolNamed(tools, "sql_local_status").handler({ name: "dev" });

    assert.doesNotMatch(queries.find((query) => query.groupBy.length > 0)!.where.sql, /not \(/);
  });

  it("says there is no claim and no writes", async () => {
    const { tools } = kit({ answers: { listSql: ok(listed) } });

    const result = await toolNamed(tools, "sql_local_status").handler({ name: "dev" });

    assert.match(result.text, /No claim on dev\./);
    assert.match(result.text, /No writes in the last 15 min\./);
  });

  it("still answers when the sandbox service does not, and says the state is unknown", async () => {
    const { tools } = kit({ answers: { listSql: failed("the service is down") } });

    const result = await toolNamed(tools, "sql_local_status").handler({ name: "dev" });

    assert.equal(result.isError, undefined);
    assert.match(result.text, /State of dev unknown: the service is down/);
  });

  it("says when the server is not one of the vault's", async () => {
    const { tools } = kit();

    const result = await toolNamed(tools, "sql_local_status").handler({ name: "dev" });

    assert.match(result.text, /dev is not a local SQL Server of this vault/);
  });
});
