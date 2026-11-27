import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { describe, it } from "node:test";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import type { PowerLoomDb } from "@powerloom/db";
import { itemsBlock, loadPbiInputs } from "./pbiInputs";

const databaseUrl = process.env.POWERLOOM_ACCESS_TEST_DATABASE_URL;

const FORM = { fields: [{ id: "decision", label: "Approve the plan?", kind: "buttons", options: ["approve", "changes"], required: true, default: null }] };
const ANSWER = { values: { decision: "changes" }, comment: "Not before May", by: "human", at: "2026-11-12T09:00:00Z" };

// The tables the PBI context reads, in a schema of its own: the query that lists a PBI's items runs on a real database.
async function withTables(test: (db: PowerLoomDb) => Promise<void>): Promise<void> {
  const target = new URL(databaseUrl!);
  assert.equal(target.hostname, "127.0.0.1");
  assert.equal(target.pathname, "/synthetic_access");
  const namespace = `pbiinputs_${randomUUID().replaceAll("-", "")}`;
  const admin = new Pool({ connectionString: databaseUrl });
  const pool = new Pool({ connectionString: databaseUrl, options: `-c search_path=${namespace}` });

  try {
    await admin.query(`create schema ${namespace}`);
    await pool.query("create table local_item(id text primary key, priority smallint, pbi_id integer, kind text not null, status text not null, title text not null, body text, resolution text, data jsonb)");
    await pool.query("create table attachment(id serial primary key, pbi_id integer, item_id text, file_name text, source_url text, text text)");
    await pool.query(
      "insert into local_item(id, pbi_id, kind, status, title, body, resolution, data) values ($1,7,'question','open','Q1','Is the plan right?',null,$2), ($3,7,'question','answered','Q2','Which env?','### 1. Approve the plan?\n\nchanges',$4), ($5,7,'finding','open','F1','A gap',null,$6), ($7,7,'finding','open','F2','Another gap',null,$8), ($9,7,'human','done','H1','Check the log','### 1. Read the log\n\nall green',$10)",
      ["Q-7-001", JSON.stringify({ why: "w", form: FORM }), "Q-7-002", JSON.stringify({ form: FORM, answer: ANSWER }), "F-1", JSON.stringify({ form: FORM }), "F-2", JSON.stringify({ type: "issue" }), "HT-7-001", JSON.stringify({ steps: [{ action: "Read the log" }], answer: { values: { step1: "all green" }, comment: null, by: "human", at: "2026-11-12T09:00:00Z" } })],
    );

    await test(drizzle(pool) as unknown as PowerLoomDb);
  } finally {
    await pool.end();
    await admin.query(`drop schema if exists ${namespace} cascade`).finally(() => admin.end());
  }
}

describe("loadPbiInputs with answer forms", () => {
  it("lists the form of an open item, the answers of an answered one, a finding only when it has a form, and the steps of an older human task as text fields", { skip: !databaseUrl }, async () => {
    await withTables(async (db) => {
      const inputs = await loadPbiInputs(db, 7);
      const block = itemsBlock(inputs.items);

      assert.deepEqual(inputs.items.map((item) => item.id), ["F-1", "HT-7-001", "Q-7-001", "Q-7-002"]);
      assert.match(block, /- Q-7-001 \(question, open\): Is the plan right\?\n  Form:\n    - Approve the plan\? \(buttons: approve \/ changes\), required\n/);
      assert.match(block, /- Q-7-002 \(question, answered\): Which env\?\n  Answer:\n    - Approve the plan\? → changes\n    - Comment → Not before May\n/);
      assert.match(block, /- F-1 \(finding, open\): A gap\n  Form:\n/);
      assert.match(block, /- HT-7-001 \(human, done\): Check the log\n  Answer:\n    - Read the log → all green\n/);
      assert.doesNotMatch(block, /F-2/);
    });
  });
});
