import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { ToolCallCount } from "../models/ToolCallCount";
import { EVERY_AGENT, isOfferedToChats, SEEN_IN_CALLS_ONLY, toolCatalog } from "./toolCatalog";

function count(tool: string, ok: number, failed: number, callers: string[]): ToolCallCount {
  return { tool, calls: ok + failed, ok, refused: 0, denied: 0, failed, callers };
}

describe("toolCatalog", () => {
  it("gives a tool only seen in calls its description and parameters from when it was last offered", () => {
    const parameters = [{ name: "url", type: "string", required: true, description: "The page" }];
    const known = [{ name: "save_document_notes", summary: "Save what a web page says.", source: EVERY_AGENT, parameters, annotations: { readOnly: false } }];

    const [row] = toolCatalog([], [count("save_document_notes", 1, 0, ["better-research"])], known);

    assert.deepEqual([row.summary, row.source, row.holders, row.parameters, row.annotations], ["Save what a web page says.", SEEN_IN_CALLS_ONLY, [], parameters, { readOnly: false }]);
  });

  it("lists every offered tool once with its holders, unused ones included, and tools only seen in calls last", () => {
    const offers = [
      { holder: "better-research", offeredAt: "", tools: [{ name: "write_result", summary: "Record the result.", source: EVERY_AGENT }, { name: "sql_query", summary: "Run one query.", source: "Read SQL (SQL Server)" }] },
      { holder: "chat", offeredAt: "", tools: [{ name: "sql_query", summary: "Run one query.", source: "Read SQL (SQL Server)" }, { name: "ref_read", summary: "Read a PBI.", source: "PowerLoom commands" }] },
    ];

    const rows = toolCatalog(offers, [count("sql_query", 1, 1, ["better-research", "chat"]), count("azure_storage_list", 1, 0, ["chat"])]);

    assert.deepEqual(rows.map((row) => [row.name, row.source, row.holders.join(","), row.calls, row.failed, row.callers.join(",")]), [
      ["write_result", EVERY_AGENT, "better-research", 0, 0, ""],
      ["ref_read", "PowerLoom commands", "chat", 0, 0, ""],
      ["sql_query", "Read SQL (SQL Server)", "better-research,chat", 2, 1, "better-research,chat"],
      ["azure_storage_list", SEEN_IN_CALLS_ONLY, "", 1, 0, "chat"],
    ]);
    assert.deepEqual(rows.filter(isOfferedToChats).map((row) => row.name), ["ref_read", "sql_query"]);
  });

  it("takes each tool's source and summary from its newest offer and still merges the holders", () => {
    const offers = [
      { holder: "implementation", offeredAt: "2026-11-01T08:00:00Z", tools: [{ name: "browser_open", summary: "Open a page (old).", source: "DevHub (run services)" }] },
      { holder: "planning", offeredAt: "2026-11-05T08:00:00Z", tools: [{ name: "browser_open", summary: "Open a page (new).", source: "Browser" }] },
    ];

    const rows = toolCatalog(offers, []);

    assert.deepEqual(rows.map((row) => [row.name, row.source, row.summary, row.holders.join(",")]), [["browser_open", "Browser", "Open a page (new).", "implementation,planning"]]);
  });

  it("keeps the newest recorded parameters and annotations when a newer offer was recorded without them, and null when none has them", () => {
    const parameters = [{ name: "url", type: "string", required: true, description: "The page." }];
    const offers = [
      { holder: "implementation", offeredAt: "2026-11-01T08:00:00Z", tools: [{ name: "browser_open", summary: "Open a page.", source: "Browser", parameters, annotations: { readOnly: false } }] },
      { holder: "planning", offeredAt: "2026-11-05T08:00:00Z", tools: [{ name: "browser_open", summary: "Open a page.", source: "Browser" }, { name: "hand_off", summary: "Hand on.", source: EVERY_AGENT }] },
    ];

    const rows = toolCatalog(offers, []);

    assert.deepEqual(rows.find((row) => row.name === "browser_open")?.parameters, parameters);
    assert.equal(rows.find((row) => row.name === "hand_off")?.parameters, null);
    assert.deepEqual(rows.find((row) => row.name === "browser_open")?.annotations, { readOnly: false });
    assert.equal(rows.find((row) => row.name === "hand_off")?.annotations, null);
  });
});
