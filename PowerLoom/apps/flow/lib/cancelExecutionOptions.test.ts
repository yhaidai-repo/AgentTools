import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { cancelExecutionOptions } from "./cancelExecutionOptions";

describe("the Cancel execution question", () => {
  it("names the execution and offers Keep and Cancel execution, never Cancel next to Cancel execution", () => {
    const options = cancelExecutionOptions("FX-9");

    assert.equal(options.title, "Cancel execution FX-9?");
    assert.equal(options.confirmLabel, "Cancel execution");
    assert.equal(options.cancelLabel, "Keep");
    assert.equal(options.isDanger, true);
  });
});
