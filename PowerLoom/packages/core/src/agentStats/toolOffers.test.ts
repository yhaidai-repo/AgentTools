import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { knownAfter } from "./toolOffers";

describe("knownAfter", () => {
  it("keeps a tool the new offer lacks and takes the offered ones as now offered", () => {
    const known = [{ name: "save_document_notes", summary: "Save notes.", source: "Every agent" }, { name: "sql_query", summary: "Old.", source: "Read SQL (SQL Server)" }];
    const offered = [{ name: "sql_query", summary: "Run one query.", source: "Read SQL (SQL Server)" }];

    assert.deepEqual(knownAfter(known, offered).map((tool) => [tool.name, tool.summary]), [["save_document_notes", "Save notes."], ["sql_query", "Run one query."]]);
  });
});
