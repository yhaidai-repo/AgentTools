import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { isLinkEditable, isProtectedNote } from "../review/protectedNotes";
import { closeRecord } from "./closeRecord";
import { maintenanceRecords, registerKindOf } from "./maintenanceRecords";
import { parseRegisterRecords } from "./parseRegisterRecords";

const PATH = "pos/pos-facts.md";

const REGISTER = "---\ntitle: Facts\n---\n# Facts\n\n"
  + "## FACT-001 Orders are archived after 30 days\n> **Current** · Created 2026-09-01 · Updated 2026-09-01 · Re-check after 2026-11-30\n\n**Checked in**: OrderArchiver.Run\n\n"
  + "## FACT-002 The export is UTF-8\n> **Stale** · Created 2026-08-01 · Updated 2026-10-01 · Re-check after 2026-10-30\n\n**Stale because**: the export now writes UTF-16.\n\n"
  + "## [RESOLVED] FACT-003 Old claim\n> **Retired** · Created 2026-01-01 · Updated 2026-02-01 · Re-check after 2026-04-01\n\n**Decision** (the user in a chat, 2026-02-01): no longer true.\n";

// Facts are only written through PowerLoom's API (the vault review marks one Stale or re-dates it there); this package reads them.
describe("reading a facts register", () => {
  it("lists Current and Stale facts as open and a Retired one as closed, with the re-check date", () => {
    const records = maintenanceRecords(PATH, REGISTER);

    assert.deepEqual(records.map((record) => [record.id, record.kind, record.status, record.isOpen]), [
      ["FACT-001", "facts", "Current", true],
      ["FACT-002", "facts", "Stale", true],
      ["FACT-003", "facts", "Retired", false],
    ]);
    assert.deepEqual(parseRegisterRecords(REGISTER).map((record) => record.recheckAfter), ["2026-11-30", "2026-10-30", "2026-04-01"]);
  });

  it("reads the place a fact was checked in and the reason a stale one no longer holds", () => {
    const [current, stale, retired] = parseRegisterRecords(REGISTER);

    assert.deepEqual([current.checkedIn, stale.staleBecause, retired.checkedIn], ["OrderArchiver.Run", "the export now writes UTF-16.", undefined]);
  });

  it("reads a note in CRLF, with a byte order mark, like any other", () => {
    const note = `\uFEFF${REGISTER.replaceAll("\n", "\r\n")}`;

    assert.deepEqual(maintenanceRecords(PATH, note).map((record) => record.status), ["Current", "Stale", "Retired"]);
    assert.deepEqual(parseRegisterRecords(note).map((record) => record.checkedIn), ["OrderArchiver.Run", undefined, undefined]);
  });

  it("knows a project's own facts note and no other", () => {
    assert.equal(registerKindOf("pos/pos-facts.md"), "facts");
    assert.equal(registerKindOf("pos/feature/pos-facts.md"), null);
    assert.equal(registerKindOf("pos/other-facts.md"), null);
  });

  it("leaves a record of another register without a re-check date", () => {
    const [record] = parseRegisterRecords("## KI-001 Wrong total\n> **Open** · Created 2026-10-01 · Updated 2026-10-01\n");

    assert.equal(record.recheckAfter, undefined);
    assert.equal(record.resolved, false);
  });

  it("closes a fact the way any record is closed", () => {
    const record = maintenanceRecords(PATH, REGISTER).find((candidate) => candidate.id === "FACT-001")!;
    const closed = closeRecord(REGISTER, record, { status: "Retired", decidedBy: "the user, 2026-11-13", decision: "The archiver was removed." }, "2026-11-13");

    assert.match(closed, /## \[RESOLVED\] FACT-001 Orders are archived after 30 days\n> \*\*Retired\*\* · Created 2026-09-01 · Updated 2026-11-13/);
    assert.deepEqual(maintenanceRecords(PATH, closed).map((candidate) => candidate.isOpen), [false, true, false]);
  });
});

describe("a register's path, whatever its case", () => {
  it("is the register on a case-insensitive disk too, for every register", () => {
    const variants: [string, string | null][] = [
      ["Shop/Shop-Facts.md", "facts"], ["SHOP/shop-FACTS.md", "facts"], ["shop/SHOP-KNOWN-ISSUES.md", "issues"], ["Shop/Shop-Open-Questions.md", "questions"],
      ["WWW-Log.md", "www"], ["Shop/Feature/Shop-Facts.md", null], ["Shop/Other-Facts.md", null],
    ];

    assert.deepEqual(variants.map(([path]) => registerKindOf(path)), variants.map(([, kind]) => kind));
  });

  it("is protected from the review whatever its case, and a facts register's links are never the review's to change", () => {
    assert.equal(isProtectedNote("Shop/Shop-Facts.md"), true);
    assert.equal(isProtectedNote("Draft/shop-topic.md"), true);
    assert.deepEqual(["shop/shop-facts.md", "Shop/Shop-Facts.md", "SHOP/SHOP-FACTS.MD"].map(isLinkEditable), [false, false, false]);
    assert.deepEqual(["shop/shop-known-issues.md", "shop/feature/orders.md", "shop/feature/shop-facts.md", "index.md", "draft/shop-topic.md"].map(isLinkEditable), [true, true, true, false, false]);
  });
});
