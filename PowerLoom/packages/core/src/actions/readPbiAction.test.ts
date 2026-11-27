import assert from "node:assert/strict";
import { it } from "node:test";
import { actionToolName } from "../actionToolName";
import { ACTIONS } from "./actionRegistry";
import { readPbiAction } from "./readPbiAction";
import { readRefAction } from "./readRefAction";

it("lists ref.read and its deprecated alias pbi.read, so ref_read and pbi_read both resolve over MCP", () => {
  const toolNames = ACTIONS.map((action) => actionToolName(action.name));

  assert.ok(toolNames.includes("ref_read"));
  assert.ok(toolNames.includes("pbi_read"));
});

it("answers pbi.read exactly as ref.read, under a description that names it deprecated", () => {
  assert.equal(readPbiAction.run, readRefAction.run);
  assert.equal(readPbiAction.input, readRefAction.input);
  assert.equal(readPbiAction.effect, "read");
  assert.match(readPbiAction.description, /^Deprecated alias of ref_read/);
});
