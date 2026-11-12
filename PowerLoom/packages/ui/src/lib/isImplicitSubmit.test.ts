import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { isImplicitSubmit } from "./isImplicitSubmit";

describe("isImplicitSubmit", () => {
  it("stops Enter in an input, so it never picks the first button's answer", () => {
    assert.equal(isImplicitSubmit("Enter", { tagName: "INPUT", type: "number" }), true);
    assert.equal(isImplicitSubmit("Enter", { tagName: "input", type: "text" }), true);
    assert.equal(isImplicitSubmit("Enter", { tagName: "INPUT", type: "checkbox" }), true);
  });

  it("leaves a new line in a textarea, a click on a button and any other key alone", () => {
    assert.equal(isImplicitSubmit("Enter", { tagName: "TEXTAREA" }), false);
    assert.equal(isImplicitSubmit("Enter", { tagName: "BUTTON", type: "submit" }), false);
    assert.equal(isImplicitSubmit("Enter", { tagName: "INPUT", type: "submit" }), false);
    assert.equal(isImplicitSubmit("a", { tagName: "INPUT", type: "number" }), false);
  });
});
