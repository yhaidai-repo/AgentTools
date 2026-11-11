import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { splitExecutionRefs } from "./executionRefs";

describe("the executions a message names", () => {
  it("are split out in order, with the text between them", () => {
    assert.deepEqual(splitExecutionRefs("FX-1 was started over as FX-22; use FX-22."), [
      { text: "FX-1", executionId: "FX-1" },
      { text: " was started over as ", executionId: null },
      { text: "FX-22", executionId: "FX-22" },
      { text: "; use ", executionId: null },
      { text: "FX-22", executionId: "FX-22" },
      { text: ".", executionId: null },
    ]);
  });

  it("leave a message without one as it is, and do not take FX-1 out of another word", () => {
    assert.deepEqual(splitExecutionRefs("Start over of nothing"), [{ text: "Start over of nothing", executionId: null }]);
    assert.deepEqual(splitExecutionRefs("AFX-1 and FX-"), [{ text: "AFX-1 and FX-", executionId: null }]);
    assert.deepEqual(splitExecutionRefs(""), []);
  });
});
