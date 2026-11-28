import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { ChipRules } from "../models/ChipRules";
import { addChips, entriesOf } from "./chipList";

const lowerEmails: ChipRules = {
  normalize: (entry) => entry.toLowerCase(),
  problemOf: (entry) => (entry.includes("@") ? null : `${entry} isn't an email address.`),
};

describe("a chip field's entries", () => {
  it("splits a pasted list on commas, semicolons, spaces and new lines", () => {
    assert.deepEqual(entriesOf(" a@x.com, b@x.com;c@x.com\n\nd@x.com  "), ["a@x.com", "b@x.com", "c@x.com", "d@x.com"]);
    assert.deepEqual(entriesOf("   "), []);
  });

  it("adds each good entry once, normalized, after the chips already there", () => {
    const added = addChips(["a@x.com"], "B@X.com a@x.com b@x.com", lowerEmails);

    assert.deepEqual(added, { chips: ["a@x.com", "b@x.com"], rest: "", problem: null });
  });

  it("keeps a bad entry in the field with its reason, and still adds the good ones", () => {
    const added = addChips([], "a@x.com nope", lowerEmails);

    assert.deepEqual(added, { chips: ["a@x.com"], rest: "nope", problem: "nope isn't an email address." });
  });
});
