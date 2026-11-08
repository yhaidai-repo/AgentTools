import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { splitBatches } from "./splitBatches";

const batchesOf = (script: string) => {
  const split = splitBatches(script);

  return split.ok ? split.batches.map((batch) => batch.trim()) : split.message;
};

describe("splitBatches", () => {
  it("keeps a script without GO as one batch", () => {
    assert.deepEqual(batchesOf("INSERT dbo.A VALUES (1);\nUPDATE dbo.A SET X = 2"), ["INSERT dbo.A VALUES (1);\nUPDATE dbo.A SET X = 2"]);
  });

  it("cuts at a GO line, in any case, with spaces or a trailing comment, on either line ending", () => {
    const script = "CREATE TABLE #t (Id int)\r\ngo\r\nINSERT #t VALUES (1)\r\n  GO  \r\nSELECT * FROM #t\nGO -- done\nSELECT 2";

    assert.deepEqual(batchesOf(script), ["CREATE TABLE #t (Id int)", "INSERT #t VALUES (1)", "SELECT * FROM #t", "SELECT 2"]);
  });

  it("drops empty batches", () => {
    assert.deepEqual(batchesOf("GO\n\nGO\nSELECT 1\nGO\nGO"), ["SELECT 1"]);
    assert.deepEqual(batchesOf("  \n"), []);
  });

  it("leaves a GO inside a string, a comment or a quoted name where it is", () => {
    const script = "SELECT 'a\nGO\nb'\n/* a\nGO\nb */\nSELECT [x\nGO\ny] FROM t\n-- GO\nSELECT 3";

    assert.deepEqual(batchesOf(script), [script]);
  });

  it("does not take GOTO, a longer name or a column list for a separator", () => {
    assert.deepEqual(batchesOf("GOTO done\nSELECT GO FROM t\nGOLF"), ["GOTO done\nSELECT GO FROM t\nGOLF"]);
  });

  it("refuses GO with a count", () => {
    assert.match(batchesOf("INSERT t VALUES (1)\nGO 5") as string, /GO with a count/);
  });

  it("handles a doubled quote inside a string and an unclosed string", () => {
    assert.deepEqual(batchesOf("SELECT 'it''s'\nGO\nSELECT 2"), ["SELECT 'it''s'", "SELECT 2"]);
    assert.deepEqual(batchesOf("SELECT 'open\nGO\nSELECT 2"), ["SELECT 'open\nGO\nSELECT 2"]);
  });
});
