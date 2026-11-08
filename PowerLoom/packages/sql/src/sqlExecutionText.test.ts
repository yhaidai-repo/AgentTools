import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { sqlExecutionText } from "./sqlExecutionText";
import type { SqlExecution } from "./models/SqlExecution";

const execution: SqlExecution = { dryRun: false, batches: 2, rowsAffected: [3, 0, 12], resultSets: [], omittedResultSets: 0, messages: [] };

describe("sqlExecutionText", () => {
  it("says a committed script is saved and lists the rows affected per statement", () => {
    const answer = sqlExecutionText(execution);

    assert.match(answer.text, /Committed: 2 batch\(es\) ran in one transaction and the changes are saved/);
    assert.match(answer.text, /Rows affected per statement \(3, in order\): 3, 0, 12\. In all: 15\./);
    assert.equal(answer.rows, 15);
    assert.equal(answer.truncated, false);
  });

  it("says a dry run changed nothing", () => {
    const answer = sqlExecutionText({ ...execution, dryRun: true });

    assert.match(answer.text, /^Dry run: 2 batch\(es\) ran and were rolled back, so nothing changed/);
    assert.doesNotMatch(answer.text, /Committed/);
  });

  it("shows the result sets as tables, the server's messages and what was left out", () => {
    const answer = sqlExecutionText({
      ...execution,
      rowsAffected: [],
      messages: ["3 rows would move"],
      resultSets: [{ columns: ["Id", "Name"], rows: [[1, "Acme"]], truncated: true, moreResultSets: 0 }],
      omittedResultSets: 4,
    });

    assert.match(answer.text, /No statement reported a row count/);
    assert.match(answer.text, /Messages from the server:\n- 3 rows would move/);
    assert.match(answer.text, /Result set 1 \(1 row\(s\)\):\n\n\| Id \| Name \|\n\| --- \| --- \|\n\| 1 \| Acme \|/);
    assert.match(answer.text, /first 200 rows only/);
    assert.match(answer.text, /4 more result set\(s\) not shown/);
    assert.equal(answer.truncated, true);
  });

  it("shortens a long list of counts", () => {
    const answer = sqlExecutionText({ ...execution, rowsAffected: Array(150).fill(1) });

    assert.match(answer.text, /\(150, in order\)/);
    assert.match(answer.text, /… \(50 more\)\. In all: 150\./);
  });
});
