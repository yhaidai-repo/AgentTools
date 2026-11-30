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
});
