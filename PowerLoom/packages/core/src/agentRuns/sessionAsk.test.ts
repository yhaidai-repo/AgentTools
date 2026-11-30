import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { sessionAskOf } from "./sessionAsk";

const callOf = (prompt: unknown) => ({ input: { prompt } });

describe("sessionAskOf", () => {
  it("is null when the call carried no prompt", () => {
    assert.equal(sessionAskOf(callOf("  ")), null);
    assert.equal(sessionAskOf({}), null);
  });

  it("drops the prompt's tags and keeps its words on one line", () => {
    assert.equal(sessionAskOf(callOf("<task>\n  Check the plan\n</task>"))?.readable, "Check the plan");
  });

  it("cuts a long prompt at a whole word with an ellipsis, and keeps the whole prompt apart", () => {
    const prompt = `${"word ".repeat(80)}tail`;
    const ask = sessionAskOf(callOf(prompt));

    assert.equal(ask?.readable.endsWith("word…"), true);
    assert.equal(ask?.full, prompt);
  });
});
