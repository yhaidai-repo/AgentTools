import assert from "node:assert/strict";
import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import type { PowerLoomDb } from "@powerloom/db";
import { readRefAction } from "../actions/readRefAction";
import type { ActionContext } from "../models/ActionContext";
import { factsBlock } from "./factsBlock";
import { readRef } from "./readRef";
import { parseRef } from "./refParser";

const POS_FACTS = "# Facts\n\n"
  + "## FACT-012 Orders are archived after 30 days\n> **Current** · Created 2026-09-01 · Updated 2026-09-01 · Re-check after 2026-11-30\n\n**Checked in**: OrderArchiver.Run\n\n"
  + "## FACT-013 The export is UTF-8\n> **Stale** · Created 2026-08-01 · Updated 2026-10-01 · Re-check after 2026-10-30\n\n**Stale because**: the export now writes UTF-16.\n";
const SHOP_FACTS = "# Facts\n\n## FACT-012 Carts expire after a day\n> **Current** · Created 2026-10-01 · Updated 2026-10-01 · Re-check after 2026-12-15\n";

// Two vaults under one vaults root; "work" has two projects with a FACT-012, "other" one.
async function withVaults(test: (db: PowerLoomDb) => Promise<void>): Promise<void> {
  const root = await mkdtemp(join(tmpdir(), "fact-ref-"));
  const prior = process.env.VAULTS_DIR;

  for (const [vault, project, text] of [["work", "pos", POS_FACTS], ["work", "shop", SHOP_FACTS], ["other", "crm", "# Facts\n\n## FACT-077 Leads close in 30 days\n> **Current** · Created 2026-10-01 · Updated 2026-10-01\n"]]) {
    await mkdir(join(root, vault, project), { recursive: true });
    await writeFile(join(root, vault, project, `${project}-facts.md`), text);
  }

  process.env.VAULTS_DIR = root;

  try {
    await test(vaultsDb());
  } finally {
    if (prior === undefined) delete process.env.VAULTS_DIR;
    else process.env.VAULTS_DIR = prior;
  }
}

// readVault: where(...) answers the vault by the name asked for (both exist); readVaults: orderBy(...) answers both.
function vaultsDb(): PowerLoomDb {
  const names = [{ name: "other", removedAt: null }, { name: "work", removedAt: null }];

  return { select: () => ({ from: () => ({ where: () => Object.assign(Promise.resolve([names[1]]), { orderBy: async () => names }) }) }) } as unknown as PowerLoomDb;
}

// factsBlock reads the proposals waiting for the user with db.execute; none here.
function noWaitingDb(): PowerLoomDb {
  return { execute: async () => ({ rows: [] }) } as unknown as PowerLoomDb;
}

describe("the FACT reference", () => {
  it("is classified before a bare item id, with its project and number", () => {
    assert.deepEqual(parseRef("FACT-12"), { family: "FACT", id: "12" });
    assert.deepEqual(parseRef(" fact-012 "), { family: "FACT", id: "12" });
    assert.deepEqual(parseRef("PowerLoom/FACT-3"), { family: "FACT", id: "3", project: "PowerLoom" });
    assert.deepEqual(parseRef("TASK-DT-1-2"), { family: "TASK", id: "DT-1-2" });
    assert.equal(parseRef("FACT-"), null);
  });

  it("reads one fact by its project-qualified reference, with its status, date, place and register", async () => {
    await withVaults(async (db) => {
      const read = await readRef(db, "", "pos/FACT-12", { vaults: ["work"] });

      assert.deepEqual(read, {
        ok: true,
        value: [
          "# FACT-012 (pos): Orders are archived after 30 days",
          "Status: Current · Re-check after 2026-11-30 · Created 2026-09-01 · Updated 2026-09-01",
          "Checked in: OrderArchiver.Run",
          "Register: work/pos/pos-facts.md",
        ].join("\n"),
      });
    });
  });

  it("reads a stale fact with the reason it no longer holds", async () => {
    await withVaults(async (db) => {
      const read = await readRef(db, "", "FACT-13", { vaults: ["work"] });

      assert.equal(read.ok, true);
      assert.match(read.ok ? read.value : "", /Status: Stale · Re-check after 2026-10-30[\s\S]*Stale because: the export now writes UTF-16\./);
    });
  });

  it("answers with every project that has the number when none is named, to read one by its project", async () => {
    await withVaults(async (db) => {
      const read = await readRef(db, "", "FACT-12", { vaults: ["work"] });

      assert.deepEqual(read, {
        ok: true,
        value: [
          "FACT-012 is in more than one project; read one with its project, e.g. pos/FACT-012:",
          "- pos/FACT-012 (work, Current): Orders are archived after 30 days",
          "- shop/FACT-012 (work, Current): Carts expire after a day",
        ].join("\n"),
      });
    });
  });

  it("reads inside the caller's vault only, and every vault for a caller with none", async () => {
    await withVaults(async (db) => {
      const inside = await readRef(db, "", "FACT-77", { vaults: ["work"] });
      const everywhere = await readRef(db, "", "FACT-77");

      assert.equal(inside.ok, false);
      assert.match(everywhere.ok ? everywhere.value : "", /^# FACT-077 \(crm\): Leads close in 30 days\nStatus: Current · Created 2026-10-01/);
    });
  });

  it("is not found for a missing number, a project without the fact and an unknown project", async () => {
    await withVaults(async (db) => {
      for (const ref of ["FACT-99", "shop/FACT-13", "nope/FACT-12"]) {
        assert.deepEqual(await readRef(db, "", ref, { vaults: ["work"] }), { ok: false, error: `Nothing found for ${ref}. Use a reference exactly as a PBI context lists it.` }, ref);
      }
    });
  });

  it("is read by ref.read inside the vault of the session", async () => {
    await withVaults(async (db) => {
      const inSession = await readRefAction.run({ db, backlogMount: "", sessionVault: "work" } as ActionContext, { ref: "pos/FACT-12" });
      const outsideSession = await readRefAction.run({ db, backlogMount: "", sessionVault: "other" } as ActionContext, { ref: "pos/FACT-12" });

      assert.equal(inSession.ok, true);
      assert.deepEqual(inSession.ok ? [inSession.value.file, inSession.value.text.split("\n")[0]] : [], [null, "# FACT-012 (pos): Orders are archived after 30 days"]);
      assert.equal(outsideSession.ok, false);
    });
  });
});

describe("the project facts pointer of a PBI's context", () => {
  it("names each project's register with its counts and none of the facts", async () => {
    await withVaults(async () => {
      const block = await factsBlock(noWaitingDb(), "work");

      assert.match(block, /^<project-facts>\nFacts are short claims proven right/);
      assert.match(block, /fact_propose; only the user confirms it\.\n- pos: pos\/pos-facts\.md \(1 current, 1 stale\)\n- shop: shop\/shop-facts\.md \(1 current\)\n<\/project-facts>$/);
      assert.doesNotMatch(block, /Orders are archived|Carts expire/);
    });
  });

  it("is left out for a vault that is not mounted and for one without facts", async () => {
    await withVaults(async () => {
      const root = process.env.VAULTS_DIR!;

      await mkdir(join(root, "empty", "pos"), { recursive: true });

      assert.equal(await factsBlock(noWaitingDb(), "missing"), "");
      assert.equal(await factsBlock(noWaitingDb(), "empty"), "");
    });
  });
});
