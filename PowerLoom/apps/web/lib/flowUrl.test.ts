import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { flowExecutionUrl, flowUrl } from "./flowUrl";

const original = process.env.FLOW_URL;

afterEach(() => {
  if (original === undefined) {
    delete process.env.FLOW_URL;
  } else {
    process.env.FLOW_URL = original;
  }
});

describe("the Flow app's execution pages", () => {
  it("are under the Flow address, 127.0.0.1:3120 unless FLOW_URL says otherwise", () => {
    delete process.env.FLOW_URL;

    assert.equal(flowExecutionUrl("FX-001"), "http://127.0.0.1:3120/executions/FX-001");

    process.env.FLOW_URL = "http://flow.local:3120/";

    assert.equal(flowExecutionUrl("FX 1"), "http://flow.local:3120/executions/FX%201");
  });

  // The installer sets FLOW_URL empty when the Flow app is not installed: a link would land on a Management 404.
  it("have no link when FLOW_URL is empty", () => {
    process.env.FLOW_URL = "";

    assert.equal(flowUrl(), "");
    assert.equal(flowExecutionUrl("FX-001"), "");
  });
});
