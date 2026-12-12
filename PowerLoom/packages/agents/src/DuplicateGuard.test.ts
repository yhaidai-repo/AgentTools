import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { DuplicateGuard } from "./DuplicateGuard";
import type { KnownItem } from "./models/KnownItem";

const TEXT = "Which time zone does the nightly archive run in for the stage environment?";
const GuardOf = DuplicateGuard as unknown as new (known: KnownItem[]) => DuplicateGuard;
const guardWith = (status: string) => new GuardOf([{ id: "Q-7-001", kind: "question", status, text: TEXT }]);

describe("DuplicateGuard", () => {
  it("refuses a near-identical repeat of a rejected question with the rejected advice", () => {
    const message = guardWith("dismissed").check("question", TEXT);

    assert.match(message ?? "", /^Not created: it repeats Q-7-001 \(rejected\):/);
    assert.match(message ?? "", /The user rejected it: go on without it and don't ask it again\.$/);
    assert.doesNotMatch(message ?? "", /Use Q-7-001/);
  });

  it("points an open or answered match to the existing item and a deleted one to the user's decision", () => {
    assert.match(guardWith("open").check("question", TEXT) ?? "", /Use Q-7-001 instead of creating a new one\.$/);
    assert.match(guardWith("deleted").check("question", TEXT) ?? "", /The user deleted it: don't create it again\.$/);
  });

  it("lets a new text through", () => {
    assert.equal(guardWith("dismissed").check("question", "Who owns the retention policy for exported orders?"), null);
  });
});
