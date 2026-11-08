import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, describe, it } from "node:test";
import * as schema from "@powerloom/db/src/schema";
import type { PowerLoomDb } from "@powerloom/db";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { activeClaim } from "./activeClaim";
import { recentWrites } from "./activityQuery";
import { claimRequestText } from "./claimRequest";
import { journalRows } from "./journalQuery";
import type { SqlLocalEnvironment } from "./models/SqlLocalEnvironment";
import { NOW } from "./sqlLocalTestKit";

// The queries of the activity guard, the claims and the journal against a real PostgreSQL: the unit tests see their SQL,
// this sees what the SQL selects. Runs only with POWERLOOM_SQLLOCAL_TEST_DATABASE_URL set to a throwaway local database,
// e.g. postgres://postgres@127.0.0.1:55432/synthetic_sqllocal; it works in a schema of its own that it drops afterwards.
const databaseUrl = process.env.POWERLOOM_SQLLOCAL_TEST_DATABASE_URL;
const MINUTE_MS = 60_000;

interface LogRow {
  agent?: string;
  run?: number | null;
  tool: string;
  outcome?: string;
  request: string;
  minutesAgo: number;
  resource?: string;
  vault?: string;
}

describe("the activity and claim queries on PostgreSQL", { skip: !databaseUrl }, () => {
  const namespace = `sqllocal_${randomUUID().replaceAll("-", "")}`;
  let admin: Pool;
  let pool: Pool;
  let db: PowerLoomDb;

  before(async () => {
    const target = new URL(databaseUrl!);

    assert.equal(target.hostname, "127.0.0.1");
    assert.equal(target.pathname, "/synthetic_sqllocal");

    admin = new Pool({ connectionString: databaseUrl });
    pool = new Pool({ connectionString: databaseUrl, options: `-c search_path=${namespace}` });
    db = drizzle(pool, { schema }) as unknown as PowerLoomDb;

    await admin.query(`create schema ${namespace}`);
    await pool.query(`create table data_access (id serial primary key, vault text not null, agent_id text not null, run_id bigint, task_id text, pbi_id integer, tool text not null, kind text not null, resource text not null, target text not null, request text not null, outcome text not null, reason text, rows integer, bytes integer, truncated boolean not null default false, started_at timestamptz not null, duration_ms integer not null)`);
  });

  after(async () => {
    await pool.end();
    await admin.query(`drop schema ${namespace} cascade`);
    await admin.end();
  });

  async function reset(rows: LogRow[]): Promise<void> {
    await pool.query("truncate data_access restart identity");

    for (const row of rows) {
      const startedAt = new Date(NOW.getTime() - row.minutesAgo * MINUTE_MS);

      await pool.query("insert into data_access (vault, agent_id, run_id, tool, kind, resource, target, request, outcome, started_at, duration_ms) values ($1, $2, $3, $4, 'sql', $5, 'h', $6, $7, $8, 1)", [row.vault ?? "work", row.agent ?? "other", row.run === undefined ? 9 : row.run, row.tool, row.resource ?? "dev", row.request, row.outcome ?? "ok", startedAt]);
    }
  }

  const since = new Date(NOW.getTime() - 15 * MINUTE_MS);
  const me = { agentId: "me", runId: 7 };

  it("finds another actor's committed writes within the window and groups them by actor and kind", async () => {
    await reset([
      { tool: "sql_execute", request: "UPDATE a", minutesAgo: 5 },
      { tool: "sql_execute", request: "UPDATE b", minutesAgo: 2 },
      { tool: "sql_local_load", request: "load shop into Shop", minutesAgo: 10 },
    ]);

    const groups = await recentWrites(db, { vault: "work", instance: "dev", since });

    assert.deepEqual(groups.map((group) => [group.agentId, group.runId, group.tool, group.writes]), [["other", 9, "sql_execute", 2], ["other", 9, "sql_local_load", 1]]);
    assert.equal(groups[0].lastAt.getTime(), NOW.getTime() - 2 * MINUTE_MS);
  });

  it("ignores the caller's own writes, a dry run, a failed write, other tools, other servers and old writes", async () => {
    await reset([
      { agent: "me", run: 7, tool: "sql_execute", request: "UPDATE own", minutesAgo: 1 },
      { tool: "sql_execute", request: "[dry run] UPDATE x", minutesAgo: 1 },
      { tool: "sql_execute", request: "UPDATE failed", outcome: "failed", minutesAgo: 1 },
      { tool: "sql_execute", request: "UPDATE refused", outcome: "refused", minutesAgo: 1 },
      { tool: "sql_query", request: "SELECT 1", minutesAgo: 1 },
      { tool: "sql_local_backup", request: "backup Shop", minutesAgo: 1 },
      { tool: "sql_execute", request: "UPDATE elsewhere", resource: "test", minutesAgo: 1 },
      { tool: "sql_execute", request: "UPDATE other vault", vault: "other", minutesAgo: 1 },
      { tool: "sql_execute", request: "UPDATE old", minutesAgo: 16 },
    ]);

    assert.deepEqual(await recentWrites(db, { vault: "work", instance: "dev", since, exclude: me }), []);
  });

  it("counts the same agent's other run as another actor, and a chat apart from a run", async () => {
    await reset([
      { agent: "me", run: 8, tool: "sql_execute", request: "UPDATE other run", minutesAgo: 3 },
      { agent: "me", run: null, tool: "sql_execute", request: "UPDATE chat", minutesAgo: 4 },
    ]);

    const others = await recentWrites(db, { vault: "work", instance: "dev", since, exclude: me });
    const chat = await recentWrites(db, { vault: "work", instance: "dev", since, exclude: { agentId: "me", runId: null } });

    assert.deepEqual(others.map((group) => group.runId).sort(), [8, null].sort());
    assert.deepEqual(chat.map((group) => group.runId), [8]);
  });

  describe("the claim", () => {
    function environmentFor(owner: string): SqlLocalEnvironment {
      return { deps: { db }, context: { vault: "work", owner }, options: { now: () => NOW } } as unknown as SqlLocalEnvironment;
    }

    function claim(owner: string, minutesLeft: number, minutesAgo: number): LogRow {
      return { tool: "sql_local_claim", request: claimRequestText({ name: "dev", minutes: 30, until: new Date(NOW.getTime() + minutesLeft * MINUTE_MS), owner }), minutesAgo };
    }

    it("is the newest successful claim, until it runs out", async () => {
      await reset([claim("owner-a", 5, 20), claim("owner-b", 10, 5)]);

      const held = await activeClaim(environmentFor("owner-c"), "dev");

      assert.equal(held?.owner, "owner-b");
      assert.equal(held?.until.getTime(), NOW.getTime() + 10 * MINUTE_MS);
    });

    it("is none once it has run out, after a release, or when the newest claim attempt was refused", async () => {
      await reset([claim("owner-a", -1, 20)]);
      assert.equal(await activeClaim(environmentFor("owner-c"), "dev"), null);

      await reset([claim("owner-a", 20, 10), { tool: "sql_local_release", request: "release dev by owner-a", minutesAgo: 5 }]);
      assert.equal(await activeClaim(environmentFor("owner-c"), "dev"), null);

      await reset([claim("owner-a", 20, 10), { ...claim("owner-b", 25, 5), outcome: "refused" }]);
      assert.equal((await activeClaim(environmentFor("owner-c"), "dev"))?.owner, "owner-a");
    });

    it("belongs to its server and vault only, and a claim older than the longest one is not read", async () => {
      await reset([{ ...claim("owner-a", 20, 5), resource: "test" }, { ...claim("owner-a", 20, 5), vault: "other" }, claim("owner-a", 20, 125)]);

      assert.equal(await activeClaim(environmentFor("owner-c"), "dev"), null);
    });
  });

  describe("the journal", () => {
    it("lists sql_execute and sql_local_ calls only, newest first, with the run, and mine keeps the caller's own", async () => {
      await reset([
        { agent: "me", run: 7, tool: "sql_execute", request: "UPDATE own", minutesAgo: 3 },
        { tool: "sql_local_claim", request: "claim dev for 30 min until x by o", minutesAgo: 2 },
        { tool: "sql_query", request: "SELECT 1", minutesAgo: 1 },
        { agent: "me", run: null, tool: "sql_local_backup", request: "backup Shop", minutesAgo: 4 },
      ]);

      const all = await journalRows(db, { vault: "work", sinceHours: 24, limit: 50 }, NOW);
      const mine = await journalRows(db, { vault: "work", sinceHours: 24, limit: 50, actor: me }, NOW);
      const myChat = await journalRows(db, { vault: "work", sinceHours: 24, limit: 50, actor: { agentId: "me", runId: null } }, NOW);

      assert.deepEqual(all.map((row) => [row.tool, row.runId]), [["sql_local_claim", 9], ["sql_execute", 7], ["sql_local_backup", null]]);
      assert.deepEqual(mine.map((row) => row.tool), ["sql_execute"]);
      assert.deepEqual(myChat.map((row) => row.tool), ["sql_local_backup"]);
    });
  });
});
