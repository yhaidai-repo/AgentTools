import assert from "node:assert/strict";
import { it } from "node:test";
import { adoUnchangedNote } from "./adoUnchangedNote";

it("says Azure DevOps is not changed only in a vault that has it", () => {
  assert.equal(adoUnchangedNote(true), " Azure DevOps is not changed.");
  assert.equal(adoUnchangedNote(false), "");
});
