import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { claimRequestText } from "./claimRequest";
import type { RecordedQuery } from "./models/RecordedQuery";
import { kit, NOW, ok, toolNamed } from "./sqlLocalTestKit";

const MINUTE_MS = 60_000;
const restored = { restoredAs: "Shop", autoBackupId: "a1", discarded: [] };

interface Logged {
  claim?: { tool: string; request: string };
  writes?: { agentId: string; runId: number | null; tool: string; writes: number; lastAt: Date }[];
}

// A data access log with the claim row and the writes the test names; the writes query is the one that groups.
function log(logged: Logged) {
  return (query: RecordedQuery) => (query.groupBy.length > 0 ? (logged.writes ?? []) : logged.claim ? [logged.claim] : []);
}

function minutesAgo(minutes: number): Date {
  return new Date(NOW.getTime() - minutes * MINUTE_MS);
}

function claimOf(owner: string, minutesLeft: number) {
  return { tool: "sql_local_claim", request: claimRequestText({ name: "dev", minutes: 30, until: new Date(NOW.getTime() + minutesLeft * MINUTE_MS), owner, note: "rebuilding orders" }) };
}

const replacing = [
  { tool: "sql_local_restore", input: { name: "dev", backup: "b1", database: "Shop" }, client: "restoreSql", answer: ok(restored) },
  { tool: "sql_local_reset", input: { name: "dev", database: "Shop" }, client: "resetSql", answer: ok(restored) },
  { tool: "sql_local_remove", input: { name: "dev" }, client: "removeSql", answer: ok(null) },
];

describe("the activity guard on restore (replacing), reset and remove", () => {
  for (const call of replacing) {
    describe(call.tool, () => {
      it("goes ahead when nobody else wrote and nobody holds a claim", async () => {
        const { tools, calls } = kit({ answers: { [call.client]: call.answer }, logRows: log({}) });

        const result = await toolNamed(tools, call.tool).handler(call.input);

        assert.equal(result.isError, undefined);
        assert.ok(calls.some((entry) => entry.method === call.client));
      });

      it("is refused, and the service not called, when another actor wrote within the window", async () => {
        const writes = [{ agentId: "data-fixer", runId: 9, tool: "sql_execute", writes: 3, lastAt: minutesAgo(4) }];
        const { tools, calls, entries } = kit({ answers: { [call.client]: call.answer }, logRows: log({ writes }) });

        const result = await toolNamed(tools, call.tool).handler(call.input);

        assert.equal(result.isError, true);
        assert.match(result.text, /data-fixer \(run 9\) changed dev 4 min ago \(sql_execute, 3 times\)/);
        assert.match(result.text, /retry in about 11 min/);
        assert.equal(calls.some((entry) => entry.method === call.client), false);
        assert.equal(entries[0].outcome, "refused");
      });

      it("is refused while another owner holds a claim, with who, the minutes left and the note", async () => {
        const { tools, calls } = kit({ answers: { [call.client]: call.answer }, logRows: log({ claim: claimOf("powerloom-run-9", 25) }) });

        const result = await toolNamed(tools, call.tool).handler(call.input);

        assert.equal(result.isError, true);
        assert.match(result.text, /dev is claimed by powerloom-run-9 for another 25 min \(until 2026-11-08T12:25:00Z\): rebuilding orders/);
        assert.match(result.text, /once powerloom-run-9 releases it \(sql_local_release\)/);
        assert.equal(calls.some((entry) => entry.method === call.client), false);
      });

      it("goes ahead when the claim has run out, or is its own", async () => {
        const expired = kit({ answers: { [call.client]: call.answer }, logRows: log({ claim: claimOf("powerloom-run-9", -1) }) });
        const own = kit({ answers: { [call.client]: call.answer }, logRows: log({ claim: claimOf("powerloom-run-7", 10) }) });

        for (const { tools } of [expired, own]) {
          const result = await toolNamed(tools, call.tool).handler(call.input);

          assert.equal(result.isError, undefined);
        }
      });
    });
  }

  it("still refuses the holder of a claim when another actor wrote, as a claim does not stop writes", async () => {
    const writes = [{ agentId: "cleaner", runId: 3, tool: "sql_local_load", writes: 1, lastAt: minutesAgo(1) }];
    const { tools } = kit({ answers: { resetSql: ok(restored) }, logRows: log({ claim: claimOf("powerloom-run-7", 10), writes }) });

    const result = await toolNamed(tools, "sql_local_reset").handler({ name: "dev", database: "Shop" });

    assert.match(result.text, /cleaner \(run 3\) changed dev 1 min ago \(sql_local_load\)/);
  });

  it("names a chat as the writer when the row has no run id", async () => {
    const writes = [{ agentId: "helper", runId: null, tool: "sql_execute", writes: 1, lastAt: minutesAgo(2) }];
    const { tools } = kit({ answers: { resetSql: ok(restored) }, logRows: log({ writes }) });

    const result = await toolNamed(tools, "sql_local_reset").handler({ name: "dev", database: "Shop" });

    assert.match(result.text, /helper \(chat\) changed dev 2 min ago/);
  });

  it("does not guard a restore as a new database, which replaces nothing", async () => {
    const writes = [{ agentId: "data-fixer", runId: 9, tool: "sql_execute", writes: 3, lastAt: minutesAgo(1) }];
    const { tools, queries } = kit({ answers: { restoreSql: ok({ restoredAs: "Shop_check", autoBackupId: null, discarded: [] }) }, logRows: log({ writes, claim: claimOf("powerloom-run-9", 25) }) });

    const result = await toolNamed(tools, "sql_local_restore").handler({ name: "dev", backup: "template", database: "Shop", asDatabase: "Shop_check" });

    assert.equal(result.isError, undefined);
    assert.deepEqual(queries, []);
  });
});

describe("the query behind the activity guard", () => {
  async function activityQuery(caller: { agentId?: string; runId?: number | null } = {}): Promise<RecordedQuery> {
    const { tools, queries } = kit({ answers: { resetSql: ok(restored) }, logRows: log({}), caller });

    await toolNamed(tools, "sql_local_reset").handler({ name: "dev", database: "Shop" });

    return queries.find((query) => query.groupBy.length > 0)!;
  }

  it("filters in SQL to this server's successful writes of the last 15 minutes, newest first, with a small limit", async () => {
    const { where, groupBy, orderBy, limit } = await activityQuery();

    assert.match(where.sql, /"data_access"\."vault" = \$1 and "data_access"\."resource" = \$2 and "data_access"\."outcome" = \$3 and "data_access"\."started_at" >= \$4/);
    assert.deepEqual(where.params.slice(0, 3), ["work", "dev", "ok"]);
    assert.equal(new Date(where.params[3] as string).toISOString(), "2026-11-08T11:45:00.000Z");
    assert.equal(groupBy.length, 3);
    assert.match(orderBy[0], /max\(.*started_at.*\) desc/);
    assert.equal(limit, 20);
  });

  it("counts a committed sql_execute and the load, restore and reset calls as writes, and a dry run as none", async () => {
    const { where } = await activityQuery();

    assert.match(where.sql, /\(\("data_access"\."tool" = \$5 and "data_access"\."request" not like \$6\) or "data_access"\."tool" in \(\$7, \$8, \$9\)\)/);
    assert.deepEqual(where.params.slice(4, 9), ["sql_execute", "[dry run]%", "sql_local_load", "sql_local_restore", "sql_local_reset"]);
  });

  it("leaves out the caller's own calls: same agent id and run id", async () => {
    const { where } = await activityQuery({ agentId: "data-fixer", runId: 7 });

    assert.match(where.sql, /not \("data_access"\."agent_id" = \$10 and "data_access"\."run_id" is not distinct from \$11\)/);
    assert.deepEqual(where.params.slice(9), ["data-fixer", 7]);
  });

  it("leaves out a chat's own calls by the missing run id, so all chats of one agent count as one actor", async () => {
    const { where } = await activityQuery({ agentId: "helper", runId: null });

    assert.match(where.sql, /not \("data_access"\."agent_id" = \$10 and "data_access"\."run_id" is null\)/);
  });
});
