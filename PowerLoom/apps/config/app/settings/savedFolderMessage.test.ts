import assert from "node:assert/strict";
import { it } from "node:test";
import { savedFolderMessage } from "./savedFolderMessage";

it("names the folder the notes go to, or the repo's own name when none is set", () => {
  assert.equal(savedFolderMessage("AgentTools", "AgentTools-flow"), "Saved. Test cases are kept under AgentTools.");
  assert.equal(savedFolderMessage(null, "AgentTools-flow"), "Saved. Test cases are kept under AgentTools-flow.");
});
