import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { schemaDrift, schemaFingerprint } from "./schemaFingerprint";

describe("schemaFingerprint", () => {
  it("keys one hash per object from the rows of the one query", async () => {
    const run = async () => [["table dbo.Account", "AA"], ["procedure dbo.Get", "BB"]];

    assert.deepEqual(await schemaFingerprint(run), { "table dbo.Account": "AA", "procedure dbo.Get": "BB" });
  });
});

describe("schemaDrift", () => {
  it("lists the added, removed and changed objects in name order, and nothing when equal", () => {
    const before = { "table dbo.A": "1", "table dbo.B": "2", "procedure dbo.P": "3" };
    const after = { "table dbo.A": "1", "table dbo.B": "9", "table dbo.C": "4" };

    assert.deepEqual(schemaDrift(before, after), ["changed: table dbo.B", "added: table dbo.C", "removed: procedure dbo.P"].sort((left, right) => left.split(": ")[1].localeCompare(right.split(": ")[1])));
    assert.deepEqual(schemaDrift(before, before), []);
  });
});
