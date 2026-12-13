import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { sql } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import type { PowerLoomDb } from "@powerloom/db";
import type { WaitingFactProposal } from "../models/WaitingFactProposal";
import { factsBlock } from "./factsBlock";
import { WAITING_IN_ALL, WAITING_PER_PROJECT } from "./waitingFactProposals";

const databaseUrl = process.env.POWERLOOM_ACCESS_TEST_DATABASE_URL;

const HEADER = "Waiting for the user: do not propose these again; a close match to one is refused and answers with its id.";
const Q42: WaitingFactProposal = { id: "Q-42", project: "pvs", kind: "known-issue", claim: "PVS Verification deltas don't read HmoInfo.IsExpired" };
const Q43: WaitingFactProposal = { id: "Q-43", project: "pos", kind: "fact", claim: "Orders are archived after 30 days" };

type Asked = { text: string; params: unknown[] };

// db.execute answers `rows` and keeps the query it was given.
function dbAnswering(rows: WaitingFactProposal[], asked: Asked[] = []): PowerLoomDb {
  return {
    execute: async (query: Parameters<PgDialect["sqlToQuery"]>[0]) => {
      const { sql: text, params } = new PgDialect().sqlToQuery(query);

      asked.push({ text, params });

      return { rows };
    },
  } as unknown as PowerLoomDb;
}

async function withVaultsRoot(vaults: Record<string, Record<string, string>>, test: () => Promise<void>): Promise<void> {
  const root = await mkdtemp(join(tmpdir(), "facts-waiting-"));
  const prior = process.env.VAULTS_DIR;

  for (const [vault, projects] of Object.entries(vaults)) {
    await mkdir(join(root, vault), { recursive: true });

    for (const [project, text] of Object.entries(projects)) {
      await mkdir(join(root, vault, project), { recursive: true });
      await writeFile(join(root, vault, project, `${project}-facts.md`), text);
    }
  }

  process.env.VAULTS_DIR = root;

  try {
    await test();
  } finally {
    if (prior === undefined) delete process.env.VAULTS_DIR;
    else process.env.VAULTS_DIR = prior;
  }
}

describe("the waiting proposals in the project facts of a PBI's context", () => {
  it("lists them with their id, project, register and claim after the registers, under the line that says not to propose them again", async () => {
    const facts = "# Facts\n\n## FACT-012 Orders are archived after 30 days\n> **Current** · Created 2026-09-01 · Updated 2026-09-01 · Re-check after 2026-11-30\n";

    await withVaultsRoot({ work: { pos: facts } }, async () => {
      const block = await factsBlock(dbAnswering([Q42, Q43]), "work");

      assert.match(block, /\n- pos: pos\/pos-facts\.md \(1 current\)\n/);
      assert.ok(block.endsWith(`\n${HEADER}\n- Q-42 (pvs, known-issue): PVS Verification deltas don't read HmoInfo.IsExpired\n- Q-43 (pos, fact): Orders are archived after 30 days\n</project-facts>`));
    });
  });

  it("is shown when no project has a fact yet, and left out when nothing waits and no fact exists", async () => {
    await withVaultsRoot({ work: {} }, async () => {
      const waitingOnly = await factsBlock(dbAnswering([Q42]), "work");

      assert.match(waitingOnly, /^<project-facts>\nFacts are short claims proven right/);
      assert.match(waitingOnly, new RegExp(`fact_propose; only the user confirms it\\.\\n${HEADER}\\n- Q-42 \\(pvs, known-issue\\): `));
      assert.equal(await factsBlock(dbAnswering([]), "work"), "");
      assert.equal(await factsBlock(dbAnswering([]), "not-mounted"), "");
    });
  });

  it("cuts a claim longer than 120 characters", async () => {
    const long = "x".repeat(150);

    await withVaultsRoot({ work: {} }, async () => {
      const block = await factsBlock(dbAnswering([{ ...Q42, claim: long }]), "work");

      assert.ok(block.includes(`- Q-42 (pvs, known-issue): ${"x".repeat(117)}...\n`));
      assert.ok(!block.includes("x".repeat(118)));
    });
  });

  it("asks the database for the vault's open fact proposals, at most 3 of each project and 12 in all, newest first", async () => {
    const asked: Asked[] = [];

    await factsBlock(dbAnswering([], asked), "work");

    assert.deepEqual(asked[0].params, ["work", WAITING_PER_PROJECT, WAITING_IN_ALL]);
    assert.deepEqual([WAITING_PER_PROJECT, WAITING_IN_ALL], [3, 12]);
    assert.match(asked[0].text, /where vault = \$1 and status = 'open' and \("local_item"\.kind = 'question' and "local_item"\.data->'fact' is not null\)/);
    assert.match(asked[0].text, /row_number\(\) over \(partition by data->'fact'->>'project' order by created_at desc\)/);
    assert.match(asked[0].text, /where place <= \$2\s+order by created_at desc\s+limit \$3/);
  });
});

// The query runs on a real database: the caps, the order and what is left out are the database's work.
async function withTable(test: (db: PowerLoomDb) => Promise<void>): Promise<void> {
  const target = new URL(databaseUrl!);
  assert.equal(target.hostname, "127.0.0.1");
  assert.equal(target.pathname, "/synthetic_access");
  const namespace = `waitingfacts_${randomUUID().replaceAll("-", "")}`;
  const admin = new Pool({ connectionString: databaseUrl });
  const pool = new Pool({ connectionString: databaseUrl, options: `-c search_path=${namespace}` });

  try {
    await admin.query(`create schema ${namespace}`);
    await pool.query("create table local_item(id text primary key, vault text not null, kind text not null, status text not null, created_at timestamptz not null, data jsonb)");
    await test(drizzle(pool) as unknown as PowerLoomDb);
  } finally {
    await pool.end();
    await admin.query(`drop schema if exists ${namespace} cascade`).finally(() => admin.end());
  }
}

async function insertRows(db: PowerLoomDb, rows: { id: string; vault?: string; kind?: string; status?: string; minute: number; data: object | null }[]): Promise<void> {
  for (const row of rows) {
    await db.execute(sql`insert into local_item(id, vault, kind, status, created_at, data) values (${row.id}, ${row.vault ?? "work"}, ${row.kind ?? "question"}, ${row.status ?? "open"}, timestamptz '2026-12-01 00:00:00+00' + ${row.minute} * interval '1 minute', ${row.data === null ? null : JSON.stringify(row.data)}::jsonb)`);
  }
}

async function inEmptyVault(read: () => Promise<string>): Promise<string> {
  let block = "";

  await withVaultsRoot({ work: {} }, async () => {
    block = await read();
  });

  return block;
}

const proposalOf = (project: string, claim: string, kind?: string) => ({ fact: { project, claim, ...(kind ? { kind } : {}) } });

describe("loadWaitingProposals on a database", () => {
  it("returns the newest open proposals of the vault, 3 of each project and 12 in all", { skip: !databaseUrl }, async () => {
    await withTable(async (db) => {
      const crowded = ["a", "b", "c", "d", "e"].flatMap((project, index) => [1, 2, 3, 4].map((n) => ({ id: `Q-${project}${n}`, minute: index * 10 + n, data: proposalOf(project, `claim ${project}${n}`) })));

      await insertRows(db, [
        ...crowded,
        { id: "Q-closed", status: "answered", minute: 100, data: proposalOf("a", "answered") },
        { id: "Q-other-vault", vault: "other", minute: 101, data: proposalOf("a", "elsewhere") },
        { id: "Q-plain-question", minute: 102, data: { blocking: false } },
        { id: "Q-no-data", minute: 103, data: null },
        { id: "HT-human", kind: "human", minute: 104, data: proposalOf("a", "a task") },
      ]);

      const block = await inEmptyVault(() => factsBlock(db, "work"));
      const lines = block.split("\n").filter((line) => line.startsWith("- Q-"));

      assert.equal(lines.length, WAITING_IN_ALL);
      assert.deepEqual(lines.map((line) => line.split(" ")[1]), ["Q-e4", "Q-e3", "Q-e2", "Q-d4", "Q-d3", "Q-d2", "Q-c4", "Q-c3", "Q-c2", "Q-b4", "Q-b3", "Q-b2"]);
      assert.ok(!block.includes("Q-closed") && !block.includes("Q-other-vault") && !block.includes("Q-plain-question") && !block.includes("HT-human"));
    });
  });

  it("names the register a proposal recommends, a fact when it recommends none", { skip: !databaseUrl }, async () => {
    await withTable(async (db) => {
      await insertRows(db, [
        { id: "Q-1", minute: 1, data: proposalOf("pvs", "an issue", "known-issue") },
        { id: "Q-2", minute: 2, data: proposalOf("pvs", "an older question") },
      ]);

      const block = await inEmptyVault(() => factsBlock(db, "work"));

      assert.ok(block.endsWith(`\n${HEADER}\n- Q-2 (pvs, fact): an older question\n- Q-1 (pvs, known-issue): an issue\n</project-facts>`));
    });
  });
});
