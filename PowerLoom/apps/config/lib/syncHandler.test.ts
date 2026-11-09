import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { handlerChoices, handlerProblem } from "./syncHandler";

describe("who handles a sync", () => {
  it("offers Flow only where the Flow app is installed, or where the vault already chose it", () => {
    assert.deepEqual(handlerChoices("management", true), ["management", "flow"]);
    assert.deepEqual(handlerChoices("management", false), ["management"]);
    assert.deepEqual(handlerChoices("flow", false), ["management", "flow"]);
  });

  it("refuses an unknown handler, and Flow without the Flow app", () => {
    assert.equal(handlerProblem("management", false), null);
    assert.equal(handlerProblem("flow", true), null);
    assert.match(handlerProblem("flow", false) ?? "", /Flow app isn't installed/);
    assert.match(handlerProblem("mail", true) ?? "", /isn't a handler/);
  });
});
