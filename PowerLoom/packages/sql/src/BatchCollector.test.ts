import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { BatchCollector } from "./BatchCollector";

describe("BatchCollector", () => {
  it("keeps the first 200 rows of a result set, flags the rest, and does not stop a write's counts", () => {
    const collector = new BatchCollector();

    collector.startResultSet([{ name: "Id" }]);
    for (let index = 0; index < 250; index++) {
      collector.addRow([index]);
    }

    collector.addRowsAffected(250);
    collector.addRowsAffected(9_000_000);

    const outcome = collector.outcome();

    assert.equal(outcome.resultSets[0].rows.length, 200);
    assert.equal(outcome.resultSets[0].truncated, true);
    assert.deepEqual(outcome.rowsAffected, [250, 9_000_000]);
  });

  it("returns at most ten result sets and counts the others", () => {
    const collector = new BatchCollector();

    for (let index = 0; index < 13; index++) {
      collector.startResultSet([{ name: "a" }]);
    }

    collector.addRow([1]);

    const outcome = collector.outcome();

    assert.equal(outcome.resultSets.length, 10);
    assert.equal(outcome.omittedResultSets, 3);
  });

  it("keeps the first twenty messages", () => {
    const collector = new BatchCollector();

    for (let index = 0; index < 30; index++) {
      collector.addMessage(`line ${index}`);
    }

    assert.equal(collector.outcome().messages.length, 20);
  });

  it("throws the last error with the earlier ones as preceding errors, each once", () => {
    const collector = new BatchCollector();
    const first = Object.assign(new Error("Invalid object name 'A'."), { number: 208 });
    const last = Object.assign(new Error("Invalid object name 'B'."), { number: 208 });

    [first, last, first].forEach((error) => collector.addError(error));

    assert.throws(() => collector.outcome(), (thrown: Error & { precedingErrors?: Error[] }) => thrown === last && thrown.precedingErrors?.length === 1 && thrown.precedingErrors[0] === first);
  });
});
