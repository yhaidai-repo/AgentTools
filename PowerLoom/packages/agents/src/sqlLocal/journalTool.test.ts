import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { journalRows } from "./journalQuery";
import { fakeLogDb } from "./fakeLogDb";
import type { JournalRow } from "./models/JournalRow";
import type { RecordedQuery } from "./models/RecordedQuery";
import { kit, NOW, toolNamed } from "./sqlLocalTestKit";

describe("journalRows", () => {
  it("asks for this vault's sql_execute and sql_local_ calls since the cut, newest first, with the limit in the query", async () => {
    const queries: RecordedQuery[] = [];

    await journalRows(fakeLogDb(() => [], queries), { vault: "work", sinceHours: 24, limit: 50 }, NOW);

    const { where, limit, orderBy } = queries[0];

    assert.match(where.sql, /"data_access"\."vault" = \$1/);
    assert.match(where.sql, /"data_access"\."started_at" >= \$2/);
    assert.match(where.sql, /"data_access"\."tool" = \$3 or "data_access"\."tool" like \$4/);
    assert.equal(where.params[0], "work");
    assert.equal(new Date(where.params[1] as string).toISOString(), "2026-11-07T12:00:00.000Z");
    assert.equal(where.params[2], "sql_execute");
    assert.equal(where.params[3], "sql\\_local\\_%");
    assert.equal(limit, 50);
    assert.match(orderBy[0], /desc/);
  });

  it("adds the connection (the log's resource) and the agent when they are given", async () => {
    const queries: RecordedQuery[] = [];

    await journalRows(fakeLogDb(() => [], queries), { vault: "work", connection: "dev", agent: "data-fixer", sinceHours: 2, limit: 10 }, NOW);

    const { where } = queries[0];

    assert.match(where.sql, /"data_access"\."resource" = \$5/);
    assert.match(where.sql, /"data_access"\."agent_id" = \$6/);
    assert.deepEqual(where.params.slice(4), ["dev", "data-fixer"]);
  });

  it("restricts to one actor by agent id and run id, and to a missing run id for a chat", async () => {
    const run: RecordedQuery[] = [];
    const chat: RecordedQuery[] = [];

    await journalRows(fakeLogDb(() => [], run), { vault: "work", actor: { agentId: "data-fixer", runId: 7 }, sinceHours: 2, limit: 10 }, NOW);
    await journalRows(fakeLogDb(() => [], chat), { vault: "work", actor: { agentId: "data-fixer", runId: null }, sinceHours: 2, limit: 10 }, NOW);

    assert.match(run[0].where.sql, /"data_access"\."agent_id" = \$5 and "data_access"\."run_id" is not distinct from \$6/);
    assert.deepEqual(run[0].where.params.slice(4), ["data-fixer", 7]);
    assert.match(chat[0].where.sql, /"data_access"\."agent_id" = \$5 and "data_access"\."run_id" is null/);
  });
});

describe("sql_local_journal", () => {
  const rows: JournalRow[] = [
    { startedAt: new Date("2026-11-08T11:30:15Z"), agentId: "data-fixer", runId: 7, tool: "sql_execute", outcome: "ok", rows: 12, request: "UPDATE dbo.Account SET Active = 0\nWHERE LastSeen < '2025-01-01'" },
    { startedAt: new Date("2026-11-08T11:00:00Z"), agentId: "data-fixer", runId: null, tool: "sql_local_backup", outcome: "ok", rows: null, request: "backup Shop (before cleanup)" },
  ];

  it("answers a Markdown table of time, agent, run, tool, outcome, rows and the request", async () => {
    const { tools, queries, entries } = kit({ logRows: () => rows });

    const result = await toolNamed(tools, "sql_local_journal").handler({});

    const lines = result.text.split("\n");

    assert.equal(lines[0], "| time | agent | run | tool | outcome | rows | request |");
    assert.equal(lines[2], "| 2026-11-08 11:30:15Z | data-fixer | 7 | sql_execute | ok | 12 | UPDATE dbo.Account SET Active = 0 WHERE LastSeen < '2025-01-01' |");
    assert.equal(lines[3], "| 2026-11-08 11:00:00Z | data-fixer | - | sql_local_backup | ok | NULL | backup Shop (before cleanup) |");
    assert.equal(queries[0].limit, 50);
    assert.equal(entries[0].tool, "sql_local_journal");
    assert.equal(entries[0].rows, 2);
  });

  it("uses the filters it is given and keeps the limit within 100", async () => {
    const { tools, queries } = kit();
    const limit = (toolNamed(tools, "sql_local_journal").input as Record<string, { safeParse: (value: unknown) => { success: boolean } }>).limit;

    await toolNamed(tools, "sql_local_journal").handler({ connection: "dev", agent: "data-fixer", sinceHours: 6, limit: 5 });

    assert.deepEqual(queries[0].where.params.slice(4), ["dev", "data-fixer"]);
    assert.equal(queries[0].limit, 5);
    assert.equal(limit.safeParse(100).success, true);
    assert.equal(limit.safeParse(101).success, false);
  });

  it("with mine, lists only the caller's own calls: its agent id and run id", async () => {
    const { tools, queries, entries } = kit({ caller: { agentId: "cleaner", runId: 12 } });

    await toolNamed(tools, "sql_local_journal").handler({ mine: true });

    assert.match(queries[0].where.sql, /"data_access"\."agent_id" = \$5 and "data_access"\."run_id" is not distinct from \$6/);
    assert.deepEqual(queries[0].where.params.slice(4), ["cleaner", 12]);
    assert.equal(entries[0].request, "journal: own calls, last 24 h");
  });

  it("with mine in a chat, matches the calls without a run id", async () => {
    const { tools, queries } = kit({ caller: { agentId: "cleaner", runId: null } });

    await toolNamed(tools, "sql_local_journal").handler({ mine: true });

    assert.match(queries[0].where.sql, /"data_access"\."run_id" is null/);
  });

  it("without mine, lists every actor's calls", async () => {
    const { tools, queries } = kit();

    await toolNamed(tools, "sql_local_journal").handler({});

    assert.doesNotMatch(queries[0].where.sql, /run_id/);
  });

  it("never shows a password a logged script held, and cuts the request to 200 characters", async () => {
    const script = `CREATE LOGIN app WITH PASSWORD = 'Hunter2!secret'; ${"x".repeat(400)}`;
    const { tools } = kit({ logRows: () => [{ ...rows[0], request: script }] });

    const result = await toolNamed(tools, "sql_local_journal").handler({});
    const cell = result.text.split("\n")[2].split(" | ")[6].replace(/ \|$/, "");

    assert.equal(result.text.includes("Hunter2"), false);
    assert.match(cell, /^CREATE LOGIN app WITH PASSWORD = \*\*\*; x+$/);
    assert.equal(cell.length, 200);
  });

  it("says so when nothing matches", async () => {
    const { tools } = kit();

    const result = await toolNamed(tools, "sql_local_journal").handler({ sinceHours: 3 });

    assert.match(result.text, /No sql_execute or sql_local_\* call matches in the last 3 hours/);
  });
});
