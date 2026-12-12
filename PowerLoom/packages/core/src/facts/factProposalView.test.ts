import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { cleanedProposalBody, factProposalOf, registerPathOf } from "./factProposalView";

const NEW_BODY = ["Proposed for the project **shop**:", "", "> Orders older than 7 days are archived.", "", "Checked in: OrderArchiver.Run", "Re-check period as a fact: the vault's setting."].join("\n");

const OLD_LINES = [
  "Add as fact adds it to shop/shop-facts.md.",
  "Add as known issue adds it to shop/shop-known-issues.md.",
  "Add as open question adds it to shop/shop-open-questions.md.",
  "Reject writes nothing.",
];

describe("cleanedProposalBody", () => {
  it("keeps the body of a new proposal as it is", () => {
    assert.equal(cleanedProposalBody(NEW_BODY), NEW_BODY);
  });

  it("drops exactly the lines the old writer added per button and for Reject", () => {
    assert.equal(cleanedProposalBody([NEW_BODY, ...OLD_LINES].join("\n")), NEW_BODY);
  });

  it("drops the line of a proposal that had only Accept and keeps a claim that mentions a register", () => {
    const body = "> The note says Add as fact adds it to the register.\nAccept adds it to shop/shop-facts.md.\nReject writes nothing.";

    assert.equal(cleanedProposalBody(body), "> The note says Add as fact adds it to the register.");
  });

  it("answers an empty text for no body", () => {
    assert.equal(cleanedProposalBody(null), "");
  });
});

describe("registerPathOf", () => {
  it("names the register file of each button, Accept being a fact", () => {
    assert.equal(registerPathOf("shop", "Add as fact"), "shop/shop-facts.md");
    assert.equal(registerPathOf("shop", "Accept"), "shop/shop-facts.md");
    assert.equal(registerPathOf("shop", "Add as known issue"), "shop/shop-known-issues.md");
    assert.equal(registerPathOf("shop", "Add as open question"), "shop/shop-open-questions.md");
  });

  it("has no file for Reject", () => {
    assert.equal(registerPathOf("shop", "Reject"), null);
  });
});

describe("factProposalOf", () => {
  it("reads the project, kind, register buttons and the recommended one of a proposal", () => {
    const data = { fact: { project: "shop", claim: "x", kind: "known-issue" }, options: ["Add as known issue", "Add as fact", "Add as open question", "Reject"], recommended: "Add as known issue" };

    assert.deepEqual(factProposalOf(data), { project: "shop", kind: "known-issue", registers: ["Add as known issue", "Add as fact", "Add as open question"], recommended: "Add as known issue" });
  });

  it("reads an old Accept and Reject proposal as a fact with one register", () => {
    const view = factProposalOf({ fact: { project: "shop", claim: "x" }, options: ["Accept", "Reject"] });

    assert.deepEqual(view, { project: "shop", kind: "fact", registers: ["Accept"], recommended: null });
  });

  it("is null for a plain question and for no data", () => {
    assert.equal(factProposalOf({ options: ["A", "B"] }), null);
    assert.equal(factProposalOf(null), null);
    assert.equal(factProposalOf(undefined), null);
  });
});
