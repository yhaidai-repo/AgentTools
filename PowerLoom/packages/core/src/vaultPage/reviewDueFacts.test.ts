import assert from "node:assert/strict";
import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import type { PowerLoomDb } from "@powerloom/db";
import { reviewDueFacts, vaultReviewOptions } from "../vaultReview";

const FACTS = "# Facts\n\n"
  + "## FACT-001 Orders are archived after 30 days\n> **Current** · Created 2026-05-01 · Updated 2026-05-01 · Re-check after 2026-08-01\n\n"
  + "## FACT-002 Prices include tax\n> **Current** · Created 2026-06-01 · Updated 2026-11-12 · Re-check after 2026-09-01\n\n"
  + "## FACT-003 Carts expire after a day\n> **Current** · Created 2026-10-01 · Updated 2026-10-01 · Re-check after 2027-01-01\n";

const OPTIONS = vaultReviewOptions({}, new Date("2026-11-14T06:00:00Z"));

async function vaultWithFacts(): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), "due-facts-vault-"));

  await mkdir(join(root, "shop"));
  await writeFile(join(root, "shop", "shop-facts.md"), FACTS);

  return root;
}

describe("reviewDueFacts", () => {
  it("offers the due facts, the most overdue first, and counts the ones the cap leaves for the next run", async () => {
    const due = await reviewDueFacts(decidedDb([]), "work", await vaultWithFacts(), OPTIONS, 1);

    assert.deepEqual(due.facts.map((fact) => fact.id), ["FACT-001"]);
    assert.equal(due.totalDue, 2);
  });

  it("leaves a fact the review could not check out for the review period, so it does not fill the cap again", async () => {
    const kept = { path: "shop/shop-facts.md", recordId: "FACT-001", decidedAt: new Date("2026-11-10T06:00:00Z") };

    const due = await reviewDueFacts(decidedDb([kept]), "work", await vaultWithFacts(), OPTIONS, 1);

    assert.deepEqual(due.facts.map((fact) => fact.id), ["FACT-002"]);
    assert.equal(due.totalDue, 1);
  });

  it("offers a kept fact again once the review period has passed since the decision", async () => {
    const kept = { path: "shop/shop-facts.md", recordId: "FACT-001", decidedAt: new Date("2026-10-20T06:00:00Z") };

    const due = await reviewDueFacts(decidedDb([kept]), "work", await vaultWithFacts(), OPTIONS, 5);

    assert.deepEqual(due.facts.map((fact) => fact.id), ["FACT-001", "FACT-002"]);
  });

  it("offers a kept fact again once its own Updated date moves past the decision", async () => {
    const kept = { path: "shop/shop-facts.md", recordId: "FACT-002", decidedAt: new Date("2026-11-10T06:00:00Z") };

    const due = await reviewDueFacts(decidedDb([kept]), "work", await vaultWithFacts(), OPTIONS, 5);

    assert.deepEqual(due.facts.map((fact) => fact.id), ["FACT-001", "FACT-002"]);
  });
});

// The review's "settled" lookup answers the given decisions that fall in its window (decided within the review period), as its query does.
function decidedDb(rows: { path: string; recordId: string; decidedAt: Date }[]): PowerLoomDb {
  const windowStart = OPTIONS.now.getTime() - OPTIONS.staleDays * 24 * 60 * 60 * 1000;
  const inWindow = rows.filter((row) => row.decidedAt.getTime() >= windowStart);
  const chain: Record<string, unknown> = { then: (resolve: (result: unknown[]) => void) => resolve(inWindow) };

  for (const method of ["select", "from", "where"]) {
    chain[method] = () => chain;
  }

  return chain as unknown as PowerLoomDb;
}
