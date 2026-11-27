import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { findAction } from "@powerloom/core";
import { agentOf } from "../userActions/testing/grantedUserAction";
import type { AgentToolset } from "./AgentToolset";
import { runToolsetOf } from "./catalog/everyTool";

// Makes the run's tools anew, which also starts its read log anew.
function readRefOf(toolset: AgentToolset) {
  return toolset.tools("first message").find((tool) => tool.name === "read_ref")!;
}

describe("a read of an earlier run, restored through the toolset's wrappers", () => {
  it("is back under its source id with the text it had, though its result ended with the limit note", async (test) => {
    test.mock.method(findAction("ref.read")!, "run", async () => ({ ok: true, value: { text: "Orders are kept 30 days." } }));

    const earlier = await runToolsetOf(agentOf("planning"), "planning");
    const { text } = await readRefOf(earlier).handler({ ref: "PBI-7" });
    const continued = await runToolsetOf(agentOf("planning"), "planning");

    readRefOf(continued).restore!({ ref: "PBI-7" }, text);

    assert.match(text, /\[source S1\]\n\[turns: /);
    assert.match(continued.readLog.find("S1")!.text, /Orders are kept 30 days\.$/);
    assert.equal(continued.readLog.find("S1")!.text, earlier.readLog.find("S1")!.text);
  });
});
