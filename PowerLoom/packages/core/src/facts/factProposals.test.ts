import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { PgDialect } from "drizzle-orm/pg-core";
import { factProposalSql } from "./factProposalSql";
import { isFactProposal } from "./factProposals";

describe("isFactProposal", () => {
  it("is true for a question that carries a fact", () => {
    assert.equal(isFactProposal({ kind: "question", data: { fact: { claim: "It holds." } } }), true);
  });

  it("is true when the row says so", () => {
    assert.equal(isFactProposal({ kind: "question", isFactProposal: true }), true);
  });

  it("is false for a question without a fact, a human task with one, and a row without data", () => {
    assert.equal(isFactProposal({ kind: "question", data: { blocking: false } }), false);
    assert.equal(isFactProposal({ kind: "human", data: { fact: {} } }), false);
    assert.equal(isFactProposal({ kind: "question", data: null }), false);
    assert.equal(isFactProposal({ kind: "question" }), false);
  });
});

describe("factProposalSql", () => {
  it("tests the kind and the fact key of the aliased table", () => {
    const { sql: text } = new PgDialect().sqlToQuery(factProposalSql("t"));

    assert.equal(text, `("t".kind = 'question' and "t".data->'fact' is not null)`);
  });
});
