import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { describe, it } from "node:test";
import { drizzle } from "drizzle-orm/node-postgres";
import { createDb, type PowerLoomDb } from "@powerloom/db";
import { readLogEntries } from "./logEntries";

const databaseUrl = process.env.POWERLOOM_ACCESS_TEST_DATABASE_URL;
const since = new Date(0);

describe("reading the error log of one vault", () => {
  it("leaves out another vault's entries and keeps those of no vault", { skip: !databaseUrl }, async () => {
    const target = new URL(databaseUrl!);

    assert.equal(target.hostname, "127.0.0.1");
    assert.equal(target.pathname, "/synthetic_access");

    const namespace = `log_${randomUUID().replaceAll("-", "")}`;
    target.searchParams.set("options", `-csearch_path=${namespace}`);

    const { pool: admin } = createDb(databaseUrl);
    const { db, pool } = createDb(target.href);

    try {
      await admin.query(`create schema ${namespace}`);
      await pool.query("create table log_entry(id serial primary key, service text, level text, message text, fingerprint text, count int default 1, first_at timestamptz default now(), last_at timestamptz default now(), run_id bigint, task_id text, pbi_id int, vault text)");
      await pool.query("insert into log_entry(level, message, vault) values ('error', 'own', 'work'), ('error', 'another', 'other'), ('error', 'system', null)");

      const ofVault = await readLogEntries(db, { since, vault: "work", limit: 10 });
      const all = await readLogEntries(db, { since, limit: 10 });

      assert.deepEqual(ofVault.map((row) => row.message).sort(), ["own", "system"]);
      assert.equal(all.length, 3);
    } finally {
      await pool.end();
      await admin.query(`drop schema if exists ${namespace} cascade`).finally(() => admin.end());
    }
  });

  it("asks the database for the vault or no vault, and for every vault when none is named", () => {
    const sqlOf = (vault?: string) => (readLogEntries(drizzle.mock() as unknown as PowerLoomDb, { since, vault, limit: 10 }) as unknown as { toSQL(): { sql: string } }).toSQL().sql;

    assert.match(sqlOf("work"), /"log_entry"\."vault" = \$\d+ or "log_entry"\."vault" is null/);
    assert.doesNotMatch(sqlOf(), /"log_entry"\."vault" (=|is null)/);
  });
});
