import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { DeadLetter } from "@/lib/deadLetters";
import { groupDeadLetters, summarizeDeadLetter } from "./deadLetterGroups";

function letter(id: string, exceptionType: string | null, exceptionMessage: string | null, messageType = "AdvanceRun"): DeadLetter {
  return { id, messageType, exceptionType, exceptionMessage, sentAt: new Date(), source: null, replayable: false };
}

const SAGA_CONFLICT = "Wolverine.Persistence.Sagas.SagaConcurrencyException";
const SAGA_MESSAGE = "Saga of type PowerLoom.Features.Runs.AgentRunSaga and id 42 was updated by another process";

describe("summarizeDeadLetter", () => {
  it("says a saga conflict in one plain line naming the saga, without the raw text", () => {
    const summary = summarizeDeadLetter(letter("a", SAGA_CONFLICT, SAGA_MESSAGE));

    assert.equal(summary, "Run state changed twice at once (AgentRunSaga)");
    assert.doesNotMatch(summary, /Wolverine|SagaConcurrencyException/);
  });

  it("names an unknown exception and the message that failed", () => {
    assert.equal(summarizeDeadLetter(letter("a", "System.TimeoutException", "boom", "SyncPbis")), "Timeout error while handling SyncPbis");
  });

  it("copes with a letter that has no exception", () => {
    assert.equal(summarizeDeadLetter(letter("a", null, null, "SyncPbis")), "Failed while handling SyncPbis");
  });
});

describe("groupDeadLetters", () => {
  it("folds repeated letters of one kind into one group with every letter kept", () => {
    const letters = [...Array.from({ length: 10 }, (_, index) => letter(`s${index}`, SAGA_CONFLICT, SAGA_MESSAGE)), letter("t", "System.TimeoutException", "x")];
    const groups = groupDeadLetters(letters);

    assert.deepEqual(groups.map((group) => [group.summary, group.letters.length]), [["Run state changed twice at once (AgentRunSaga)", 10], ["Timeout error while handling AdvanceRun", 1]]);
  });

  it("counts a kind by the database's total, not by the letters loaded", () => {
    const letters = Array.from({ length: 50 }, (_, index) => letter(`s${index}`, SAGA_CONFLICT, SAGA_MESSAGE));
    const kinds = [{ messageType: "AdvanceRun", exceptionType: SAGA_CONFLICT, saga: "AgentRunSaga", count: 6516 }];

    assert.deepEqual(groupDeadLetters(letters, kinds).map((group) => [group.letters.length, group.total]), [[50, 6516]]);
  });

  it("makes a group of its own for a cause the database counts but no loaded letter has, so the groups add up", () => {
    const letters = Array.from({ length: 50 }, (_, index) => letter(`s${index}`, SAGA_CONFLICT, SAGA_MESSAGE));
    const kinds = [
      { messageType: "AdvanceRun", exceptionType: SAGA_CONFLICT, saga: "AgentRunSaga", count: 6549 },
      { messageType: "SyncPbis", exceptionType: "System.TimeoutException", saga: null, count: 10 },
      { messageType: "SyncPbis", exceptionType: null, saga: null, count: 5 },
      { messageType: "", exceptionType: null, saga: null, count: 3 },
    ];
    const groups = groupDeadLetters(letters, kinds);

    assert.deepEqual(groups.map((group) => [group.summary, group.letters.length, group.total]), [
      ["Run state changed twice at once (AgentRunSaga)", 50, 6549],
      ["Timeout error while handling SyncPbis", 0, 10],
      ["Failed while handling SyncPbis", 0, 5],
      ["Other errors", 0, 3],
    ]);
    assert.equal(groups.reduce((sum, group) => sum + group.total, 0), 6567);
  });

  it("falls back to the letters loaded when no count is known, and never counts fewer than it loaded", () => {
    const letters = [letter("a", SAGA_CONFLICT, SAGA_MESSAGE), letter("b", SAGA_CONFLICT, SAGA_MESSAGE)];

    assert.equal(groupDeadLetters(letters)[0].total, 2);
    assert.equal(groupDeadLetters(letters, [{ messageType: "AdvanceRun", exceptionType: SAGA_CONFLICT, saga: "AgentRunSaga", count: 1 }])[0].total, 2);
  });
});
