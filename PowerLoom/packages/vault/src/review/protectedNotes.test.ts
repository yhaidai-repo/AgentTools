import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { isLinkEditable, isProtectedNote } from "./protectedNotes";

describe("the saved test cases", () => {
  it("are protected from the vault review, in any case, at any depth", () => {
    assert.equal(isProtectedNote("test-cases/AgentTools/autotest.md"), true);
    assert.equal(isProtectedNote("Test-Cases/AgentTools/_ids"), true);
    assert.equal(isProtectedNote("test-cases/autotest.md"), true);
  });

  it("are not link-editable: the API is their only writer", () => {
    assert.equal(isLinkEditable("test-cases/AgentTools/autotest.md"), false);
    assert.equal(isLinkEditable("Test-Cases/AgentTools/autotest.md"), false);
  });

  it("leave the other rules as they were", () => {
    assert.equal(isProtectedNote("index.md"), true);
    assert.equal(isProtectedNote("draft/x.md"), true);
    assert.equal(isProtectedNote("shop/shop-index.md"), true);
    assert.equal(isProtectedNote("shop/orders/orders.md"), false);
    assert.equal(isLinkEditable("shop/orders/orders.md"), true);
    assert.equal(isLinkEditable("code-rules/Orders.md"), true);
  });
});
