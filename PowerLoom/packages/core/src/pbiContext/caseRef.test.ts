import assert from "node:assert/strict";
import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { repo, type PowerLoomDb } from "@powerloom/db";
import { readRefAction } from "../actions/readRefAction";
import type { ActionContext } from "../models/ActionContext";
import { P1_NOTE } from "../testSuite/p1NoteFixture";
import { readRef } from "./readRef";
import { parseRef } from "./refParser";

const FLOW_NOTE = "### CASE-004 Open the flow\n> **Draft** · agent · Created: 2026-12-04\n- Criterion: The flow opens\n- Source: s\n- Data: none\n- Steps:\n  1. Open\n- Expected: opens\n- Last result: none\n";
const ORDERS_NOTE = "### CASE-001 Place an order\n> **Active** · hand · Created: 2026-12-04\n- Criterion: An order is placed\n- Source: s\n- Data: none\n- Steps:\n  1. Order\n- Expected: placed\n- Last result: none\n";

// "work" keeps AgentTools-flow's cases under the folder key AgentTools and Orders' under its own name; "other" has a case of its own.
async function withVaults(test: (db: PowerLoomDb) => Promise<void>): Promise<void> {
  await withVaultsAndRepos(CATALOGUE, test);
}

async function withVaultsAndRepos(repos: CatalogueRepo[], test: (db: PowerLoomDb) => Promise<void>): Promise<void> {
  const root = await mkdtemp(join(tmpdir(), "case-ref-"));
  const prior = process.env.VAULTS_DIR;
  const notes: [string, string, string][] = [["work", "AgentTools/autotest.md", P1_NOTE], ["work", "AgentTools/flow.md", FLOW_NOTE], ["work", "Orders/checkout.md", ORDERS_NOTE], ["other", "Crm/leads.md", ORDERS_NOTE.replace("CASE-001", "CASE-077")]];

  for (const [vault, path, text] of notes) {
    await mkdir(join(root, vault, "test-cases", path.split("/")[0]), { recursive: true });
    await writeFile(join(root, vault, "test-cases", path), text);
  }

  process.env.VAULTS_DIR = root;

  try {
    await test(fakeDb(repos));
  } finally {
    if (prior === undefined) delete process.env.VAULTS_DIR;
    else process.env.VAULTS_DIR = prior;
  }
}

type CatalogueRepo = { name: string; folder: string | null };

const CATALOGUE: CatalogueRepo[] = [{ name: "AgentTools-flow", folder: "AgentTools" }, { name: "Orders", folder: null }];

// The database filters the catalogue by the qualifier; this fake answers with the rows that would match.
function fakeDb(repos: CatalogueRepo[]): PowerLoomDb {
  const names = [{ name: "other", removedAt: null }, { name: "work", removedAt: null }];
  const vaults = { where: () => Object.assign(Promise.resolve([names[1]]), { orderBy: async () => names }) };

  return { select: () => ({ from: (table: unknown) => (table === repo ? { where: async () => repos } : vaults) }) } as unknown as PowerLoomDb;
}

async function textOf(db: PowerLoomDb, ref: string): Promise<string> {
  const read = await readRef(db, "", ref, { vaults: ["work"] });

  return read.ok ? read.value : "";
}

describe("the CASE reference", () => {
  it("is classified before a bare item id, with its repo and number", () => {
    assert.deepEqual(parseRef("CASE-14"), { family: "CASE", id: "14" });
    assert.deepEqual(parseRef(" case-014 "), { family: "CASE", id: "14" });
    assert.deepEqual(parseRef("AgentTools/CASE-3"), { family: "CASE", id: "3", repo: "AgentTools" });
    assert.deepEqual(parseRef("TASK-DT-1-2"), { family: "TASK", id: "DT-1-2" });
    assert.equal(parseRef("CASE-"), null);
    assert.equal(parseRef("TC-55012")?.family, "TC");
  });

  it("reads one case by its folder key or its catalogue name, with its status, last result, note and version", async () => {
    await withVaults(async (db) => {
      for (const ref of ["AgentTools/CASE-1", "agenttools/CASE-001", "AgentTools-flow/CASE-1"]) {
        const read = await readRef(db, "", ref, { vaults: ["work"] });
        const text = read.ok ? read.value : "";

        assert.match(text, /^# AgentTools\/CASE-001 \(autotest\): Open the list\nStatus: Active · agent · Created 2026-12-03 · Last result: pass 2026-12-04 build build 1\.2 · x RUN-9120 bug B-77\nNote: work\/test-cases\/AgentTools\/autotest\.md\nVersion: 4a46048a2099\n\n### CASE-001 Open the list/, ref);
      }
    });
  });

  it("answers with every repo that has the number when none is named, and reads a number only one repo has", async () => {
    await withVaults(async (db) => {
      assert.deepEqual(await readRef(db, "", "CASE-1", { vaults: ["work"] }), {
        ok: true,
        value: [
          "CASE-001 is in more than one repo; read one with its repo, e.g. AgentTools/CASE-001:",
          "- AgentTools/CASE-001 (work, Active): Open the list",
          "- Orders/CASE-001 (work, Active): Place an order",
        ].join("\n"),
      });
      assert.match(await textOf(db, "CASE-4"), /^# AgentTools\/CASE-004 \(flow\): Open the flow\nStatus: Draft · agent · Created 2026-12-04 · Last result: never run/);
    });
  });

  it("reads inside the caller's vault only, and every vault for a caller with none", async () => {
    await withVaults(async (db) => {
      const inside = await readRef(db, "", "CASE-77", { vaults: ["work"] });
      const everywhere = await readRef(db, "", "CASE-77");

      assert.equal(inside.ok, false);
      assert.match(everywhere.ok ? everywhere.value : "", /^# Crm\/CASE-077 \(leads\)/);
    });
  });

  it("is not found for a missing number and for a repo without the case", async () => {
    await withVaults(async (db) => {
      assert.deepEqual(await readRef(db, "", "CASE-99", { vaults: ["work"] }), { ok: false, error: "Nothing found for CASE-99. Use a reference exactly as a PBI context lists it." });
    });

    await withVaultsAndRepos([CATALOGUE[1]], async (db) => {
      assert.equal((await readRef(db, "", "Orders/CASE-4", { vaults: ["work"] })).ok, false);
    });

    await withVaultsAndRepos([], async (db) => {
      assert.equal((await readRef(db, "", "nope/CASE-1", { vaults: ["work"] })).ok, false);
    });
  });

  it("is read by ref.read inside the vault of the session", async () => {
    await withVaults(async (db) => {
      const inSession = await readRefAction.run({ db, backlogMount: "", sessionVault: "work" } as ActionContext, { ref: "AgentTools/CASE-4" });
      const outsideSession = await readRefAction.run({ db, backlogMount: "", sessionVault: "other" } as ActionContext, { ref: "AgentTools/CASE-4" });

      assert.equal(inSession.ok, true);
      assert.equal(outsideSession.ok, false);
    });
  });
});
