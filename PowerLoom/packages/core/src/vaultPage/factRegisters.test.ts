import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import type { PowerLoomDb } from "@powerloom/db";
import { VaultIndex } from "@powerloom/vault";
import { getVaultRegistersAction } from "../actions/getVaultRegistersAction";
import type { ActionContext } from "../models/ActionContext";
import { candidateCount, reviewCandidates, vaultReviewOptions } from "../vaultReview";
import { isDue, readDueFacts } from "./dueFacts";
import { factRows } from "./registerRows";
import { readVaultRegisters } from "./vaultRegisters";

const POS_FACTS = "---\ntitle: Facts\n---\n# Facts\n\n"
  + "## FACT-001 Orders are archived after 30 days\n> **Current** · Created 2026-09-01 · Updated 2026-09-01 · Re-check after 2026-11-30\n\n**Checked in**: OrderArchiver.Run\n\n"
  + "## FACT-002 The export is UTF-8\n> **Stale** · Created 2026-08-01 · Updated 2026-10-01 · Re-check after 2026-10-30\n\n**Stale because**: the export now writes UTF-16.\n\n"
  + "## [RESOLVED] FACT-003 Old claim\n> **Retired** · Created 2026-01-01 · Updated 2026-02-01 · Re-check after 2026-04-01\n\n**Decision** (the user, 2026-02-01): no longer true.\n\n"
  + "## FACT-004 Prices include tax\n> **Current** · Created 2026-05-01 · Updated 2026-05-01 · Re-check after 2026-08-01\n\n"
  + "## FACT-005 Undated claim\n> **Current** · Created 2026-05-01 · Updated 2026-05-01\n";

const SHOP_FACTS = "# Facts\n\n## FACT-001 Carts expire after a day\n> **Current** · Created 2026-10-01 · Updated 2026-10-01 · Re-check after 2026-09-15\n";

async function vaultWithFacts(): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), "facts-vault-"));

  await mkdir(join(root, "pos"));
  await mkdir(join(root, "shop"));
  await mkdir(join(root, "crm"));
  await writeFile(join(root, "pos", "pos-facts.md"), `﻿${POS_FACTS.replaceAll("\n", "\r\n")}`);
  await writeFile(join(root, "shop", "shop-facts.md"), SHOP_FACTS);
  await writeFile(join(root, "shop", "shop-known-issues.md"), "# Known issues\n\n## KI-001 Wrong total\n> **Open** · Created 2026-10-01 · Updated 2026-10-01\n");

  return root;
}

describe("readVaultRegisters", () => {
  it("returns the facts of every project as a fourth register, live ones first, in a CRLF note with a byte order mark too", async () => {
    const registers = await readVaultRegisters(await vaultWithFacts());

    assert.deepEqual(registers.facts.map((fact) => [fact.project, fact.id, fact.status, fact.resolved]), [
      ["pos", "FACT-002", "Stale", false],
      ["shop", "FACT-001", "Current", false],
      ["pos", "FACT-001", "Current", false],
      ["pos", "FACT-004", "Current", false],
      ["pos", "FACT-005", "Current", false],
      ["pos", "FACT-003", "Retired", true],
    ]);
    assert.equal(registers.facts.find((fact) => fact.id === "FACT-001" && fact.project === "pos")?.path, "pos/pos-facts.md");
    assert.equal(registers.issues.length, 1);
    assert.deepEqual(registers.questions, []);
  });

  it("reads the date, the place and the reason of a fact", async () => {
    const { facts } = await readVaultRegisters(await vaultWithFacts());
    const pos = (id: string) => facts.find((fact) => fact.project === "pos" && fact.id === id)!;

    assert.deepEqual([pos("FACT-001").recheckAfter, pos("FACT-001").checkedIn, pos("FACT-002").staleBecause, pos("FACT-005").recheckAfter], ["2026-11-30", "OrderArchiver.Run", "the export now writes UTF-16.", undefined]);
  });

  it("has no facts for a vault without a facts register", async () => {
    const root = await mkdtemp(join(tmpdir(), "no-facts-"));

    await mkdir(join(root, "pos"));

    assert.deepEqual((await readVaultRegisters(root)).facts, []);
  });
});

describe("readDueFacts", () => {
  const TODAY = "2026-11-13";

  it("returns only the Current facts past their date, the most overdue first, and counts them all", async () => {
    const due = await readDueFacts(await vaultWithFacts(), TODAY, 10);

    assert.deepEqual(due.facts.map((fact) => `${fact.project}/${fact.id}`), ["pos/FACT-005", "pos/FACT-004", "shop/FACT-001"]);
    assert.equal(due.totalDue, 3);
  });

  it("leaves out a fact whose date has not passed, a stale one and a retired one", async () => {
    const due = await readDueFacts(await vaultWithFacts(), "2026-08-01", 10);

    assert.deepEqual(due.facts.map((fact) => `${fact.project}/${fact.id}`), ["pos/FACT-005"]);
  });

  it("returns at most the cap per call and still says how many are due", async () => {
    const due = await readDueFacts(await vaultWithFacts(), TODAY, 2);

    assert.deepEqual(due.facts.map((fact) => `${fact.project}/${fact.id}`), ["pos/FACT-005", "pos/FACT-004"]);
    assert.equal(due.totalDue, 3);
  });

  it("is due strictly after the date: on the day itself the fact is not yet", async () => {
    const [onDay] = (await readVaultRegisters(await vaultWithFacts())).facts.filter((fact) => fact.id === "FACT-001" && fact.project === "pos");

    assert.deepEqual([isDue(onDay, "2026-11-30"), isDue(onDay, "2026-12-01")], [false, true]);
  });
});

describe("factRows", () => {
  it("shows the date, the place and the reason with a fact, and asks attention for a stale one", async () => {
    const rows = factRows((await readVaultRegisters(await vaultWithFacts())).facts.filter((fact) => fact.project === "pos"));
    const row = (id: string) => rows.find((entry) => entry.id === id)!;

    assert.deepEqual(row("FACT-001").facts, ["re-check after 2026-11-30", "checked in: OrderArchiver.Run"]);
    assert.deepEqual([row("FACT-002").needsAttention, row("FACT-002").facts.at(-1)], [true, "stale because: the export now writes UTF-16."]);
    assert.deepEqual([row("FACT-001").needsAttention, row("FACT-003").isOpen, /^pos-FACT-001-\d+$/.test(row("FACT-001").key)], [false, false, true]);
  });
});

describe("vault_registers", () => {
  async function registers(kind: "all" | "facts" | "issues", openOnly: boolean) {
    const root = await vaultWithFacts();
    const prior = process.env.VAULTS_DIR;
    const vaultsRoot = await mkdtemp(join(tmpdir(), "facts-vaults-"));

    await mkdir(join(vaultsRoot, "work"));
    await writeFile(join(vaultsRoot, "work", ".keep"), "");
    process.env.VAULTS_DIR = vaultsRoot;

    try {
      for (const project of ["pos", "shop"]) {
        await mkdir(join(vaultsRoot, "work", project));
        await writeFile(join(vaultsRoot, "work", project, `${project}-facts.md`), await readFile(join(root, project, `${project}-facts.md`), "utf8"));
      }

      const db = { select: () => ({ from: () => ({ where: async () => [{ name: "work", removedAt: null }] }) }) } as unknown as PowerLoomDb;
      const outcome = await getVaultRegistersAction.run({ db } as ActionContext, { vault: "work", kind, openOnly });

      assert.equal(outcome.ok, true);

      return outcome.ok ? outcome.value : null!;
    } finally {
      if (prior === undefined) delete process.env.VAULTS_DIR;
      else process.env.VAULTS_DIR = prior;
    }
  }

  it("lists the live facts with kind facts and no other register", async () => {
    const result = await registers("facts", true);

    assert.deepEqual(result.facts.map((row) => `${row.project}/${row.id}`).sort(), ["pos/FACT-001", "pos/FACT-002", "pos/FACT-004", "pos/FACT-005", "shop/FACT-001"]);
    assert.deepEqual([result.www, result.issues, result.questions], [[], [], []]);
  });

  it("adds the retired facts when openOnly is false and answers the facts with all registers", async () => {
    const result = await registers("all", false);

    assert.ok(result.facts.some((row) => row.id === "FACT-003" && row.status === "Retired"));
  });

  it("answers no facts for another register", async () => {
    assert.deepEqual((await registers("issues", true)).facts, []);
  });
});

describe("the vault review", () => {
  it("does not list facts among the open records it checks, whatever their date", async () => {
    const note = (path: string, content: string) => ({ path, name: path.split("/").pop()!.replace(/\.md$/, ""), title: path, mtime: new Date("2026-11-01"), content });
    const index = new VaultIndex("work", [note("pos/pos-facts.md", POS_FACTS), note("shop/shop-known-issues.md", "# Known issues\n\n## KI-001 Wrong total\n> **Open** · Created 2026-10-01 · Updated 2026-10-01\n")], [], []);
    const candidates = await reviewCandidates(emptyDb(), index, vaultReviewOptions({}, new Date("2026-11-13")));

    assert.deepEqual(candidates.records.map((record) => record.id), ["KI-001"]);
    assert.equal(candidateCount(candidates), 1);
  });
});

// Every query of the review's "settled" lookups answers no rows.
function emptyDb(): PowerLoomDb {
  const chain: Record<string, unknown> = { then: (resolve: (rows: unknown[]) => void) => resolve([]) };

  for (const method of ["select", "from", "leftJoin", "where", "orderBy", "limit"]) {
    chain[method] = () => chain;
  }

  return chain as unknown as PowerLoomDb;
}
